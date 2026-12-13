import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { skipOf, toPage } from '../../../common/pagination/page.response.js';
import type { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../infra/prisma/prisma.service.js';
import { isUniqueViolationError } from '../category-visibility.js';
import { slugify } from '../import/slug.js';
import { storefrontProductWhere } from '../storefront.js';
import type {
  CreateLookDto,
  ListAdminLooksQuery,
  LookItemInputDto,
  UpdateLookDto,
} from './dto/admin-look.dto.js';
import type { AdminLookPage, AdminLookResponse } from './dto/admin-look.response.js';
import type { LookAudience } from './dto/look.response.js';
import { lookOrder } from './looks.service.js';

const adminLookInclude = {
  occasion: { select: { code: true, name: true } },
  items: {
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    select: {
      sortOrder: true,
      color: { select: { code: true } },
      product: {
        select: {
          id: true,
          slug: true,
          name: true,
          styleNumber: true,
          images: {
            orderBy: { sortOrder: 'asc' },
            take: 12,
            select: { url: true, color: { select: { code: true } } },
          },
        },
      },
    },
  },
} satisfies Prisma.LookInclude;

type AdminLookRow = Prisma.LookGetPayload<{ include: typeof adminLookInclude }>;

const notFound = () => new NotFoundException('Không tìm thấy bộ phối');

/**
 * Quan tri bo phoi (ADR-217). Moi lan tao hay sua ghi `source = ADMIN`: script luat
 * (scripts/seed-looks.ts) khong dung toi bo quan tri da cham. Xoa la tat bo (xem `remove`).
 */
@Injectable()
export class AdminLooksService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: ListAdminLooksQuery): Promise<AdminLookPage> {
    const where: Prisma.LookWhereInput =
      query.status === 'all' ? {} : { isActive: query.status === 'active' };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.look.count({ where }),
      this.prisma.look.findMany({
        where,
        include: adminLookInclude,
        orderBy: lookOrder,
        skip: skipOf(query),
        take: query.pageSize,
      }),
    ]);
    const visible = await this.visibleProductIds(rows);
    return toPage(
      rows.map((row) => toAdminLook(row, visible)),
      total,
      query,
    );
  }

  async findById(id: string): Promise<AdminLookResponse> {
    const row = await this.prisma.look.findUnique({ where: { id }, include: adminLookInclude });
    if (!row) throw notFound();
    return toAdminLook(row, await this.visibleProductIds([row]));
  }

  async create(dto: CreateLookDto): Promise<AdminLookResponse> {
    let id: string;
    try {
      id = await this.prisma.$transaction(async (tx) => {
        const occasionId = (await resolveOccasion(tx, dto.occasionCode)) ?? null;
        const items = await resolveItems(tx, dto.items);
        const slug = dto.slug ?? (await uniqueSlug(tx, slugify(dto.title) || 'bo-phoi'));
        const sortOrder =
          dto.sortOrder ??
          ((await tx.look.aggregate({ _max: { sortOrder: true } }))._max.sortOrder ?? -1) + 1;
        const look = await tx.look.create({
          data: {
            slug,
            title: dto.title,
            note: dto.note ?? null,
            audience: dto.audience ?? null,
            occasionId,
            coverImageUrl: dto.coverImageUrl ?? null,
            sortOrder,
            isActive: dto.isActive ?? true,
            source: 'ADMIN',
            items: { create: items },
          },
          select: { id: true },
        });
        return look.id;
      });
    } catch (error) {
      if (isUniqueViolationError(error)) {
        throw new ConflictException({
          error: 'LOOK_SLUG_TAKEN',
          message: 'Slug bộ phối đã được dùng; đặt slug khác.',
        });
      }
      throw error;
    }
    return this.findById(id);
  }

  async update(id: string, dto: UpdateLookDto): Promise<AdminLookResponse> {
    await this.prisma.$transaction(async (tx) => {
      const updatedAt = await lockLook(tx, id);
      if (dto.expectedUpdatedAt && updatedAt.toISOString() !== dto.expectedUpdatedAt) {
        throw new ConflictException({
          error: 'LOOK_CONFLICT',
          message: 'Bộ phối vừa được sửa ở nơi khác. Tải lại để xem bản mới nhất.',
        });
      }
      const occasionId = await resolveOccasion(tx, dto.occasionCode);
      const items = dto.items ? await resolveItems(tx, dto.items) : undefined;
      await tx.look.update({
        where: { id },
        data: {
          ...(dto.title !== undefined ? { title: dto.title } : {}),
          ...(dto.note !== undefined ? { note: dto.note } : {}),
          ...(dto.audience !== undefined ? { audience: dto.audience } : {}),
          ...(occasionId !== undefined ? { occasionId } : {}),
          ...(dto.coverImageUrl !== undefined ? { coverImageUrl: dto.coverImageUrl } : {}),
          ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          source: 'ADMIN',
          updatedAt: nextUpdatedAt(updatedAt),
        },
      });
      if (items) {
        await tx.lookItem.deleteMany({ where: { lookId: id } });
        await tx.lookItem.createMany({ data: items.map((item) => ({ ...item, lookId: id })) });
      }
    });
    return this.findById(id);
  }

  /**
   * Xoa mem: tat bo va danh dau ADMIN, khong xoa dong. Repo khong xoa cung danh muc hay san pham
   * (chi an), va DELETE khuyen mai cung chi ngung; giu dong con de script luat khong ghep lai mot
   * bo quan tri da bo. Bat lai bang PATCH isActive=true.
   */
  async remove(id: string): Promise<AdminLookResponse> {
    await this.prisma.$transaction(async (tx) => {
      const updatedAt = await lockLook(tx, id);
      await tx.look.update({
        where: { id },
        data: { isActive: false, source: 'ADMIN', updatedAt: nextUpdatedAt(updatedAt) },
      });
    });
    return this.findById(id);
  }

  private async visibleProductIds(rows: AdminLookRow[]): Promise<Set<string>> {
    const ids = [...new Set(rows.flatMap((row) => row.items.map((item) => item.product.id)))];
    if (ids.length === 0) return new Set();
    const visible = await this.prisma.product.findMany({
      where: storefrontProductWhere({ id: { in: ids } }),
      select: { id: true },
    });
    return new Set(visible.map((row) => row.id));
  }
}

function toAdminLook(row: AdminLookRow, visible: ReadonlySet<string>): AdminLookResponse {
  const items = row.items.map((item) => {
    const colorCode = item.color?.code ?? null;
    const images = item.product.images;
    const image = (colorCode && images.find((img) => img.color?.code === colorCode)) || images[0];
    return {
      productId: item.product.id,
      productSlug: item.product.slug,
      productName: item.product.name,
      styleNumber: item.product.styleNumber,
      imageUrl: image?.url ?? null,
      colorCode,
      sortOrder: item.sortOrder,
      productVisible: visible.has(item.product.id),
    };
  });
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    note: row.note,
    audience: row.audience as LookAudience | null,
    occasion: row.occasion ? { code: row.occasion.code, name: row.occasion.name } : null,
    coverImageUrl: row.coverImageUrl,
    sortOrder: row.sortOrder,
    isActive: row.isActive,
    source: row.source,
    publiclyVisible: row.isActive && items.length > 0 && items.every((item) => item.productVisible),
    items,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Khoa dong bo phoi trong giao dich (hai tab cung sua thi tuan tu); tra updated_at hien tai. */
async function lockLook(tx: Prisma.TransactionClient, id: string): Promise<Date> {
  const [row] = await tx.$queryRaw<{ updated_at: Date }[]>`
    SELECT updated_at FROM public.looks WHERE id = ${id}::uuid FOR UPDATE`;
  if (!row) throw notFound();
  return row.updated_at;
}

/** updated_at la token CAS: tang it nhat 1 ms de hai lan sua trong cung mot ms van khac nhau. */
function nextUpdatedAt(previous: Date): Date {
  const now = new Date();
  return now.getTime() > previous.getTime() ? now : new Date(previous.getTime() + 1);
}

/** undefined: khong doi; null: bo dip; ma: phai la dip dang bat. */
async function resolveOccasion(
  tx: Prisma.TransactionClient,
  code: string | null | undefined,
): Promise<string | null | undefined> {
  if (code === undefined || code === null) return code;
  const occasion = await tx.occasion.findFirst({
    where: { code, isActive: true },
    select: { id: true },
  });
  if (!occasion) {
    throw new UnprocessableEntityException({
      error: 'OCCASION_NOT_FOUND',
      message: `Dịp mặc không tồn tại hoặc đang tắt: ${code}.`,
    });
  }
  return occasion.id;
}

/** San pham phai ton tai (an van duoc, bo se khong hien cong khai); mau phai la mau san pham dang co. */
async function resolveItems(tx: Prisma.TransactionClient, items: LookItemInputDto[]) {
  const ids = items.map((item) => item.productId);
  const products = await tx.product.findMany({
    where: { id: { in: ids } },
    select: { id: true, variants: { select: { color: { select: { id: true, code: true } } } } },
  });
  const byId = new Map(products.map((product) => [product.id, product]));
  const missing = ids.filter((id) => !byId.has(id));
  if (missing.length > 0) {
    throw new UnprocessableEntityException({
      error: 'LOOK_PRODUCT_NOT_FOUND',
      message: `Không tìm thấy sản phẩm: ${missing.join(', ')}.`,
    });
  }
  return items.map((item, index) => {
    let colorId: string | null = null;
    if (item.colorCode) {
      const color = byId
        .get(item.productId)!
        .variants.map((variant) => variant.color)
        .find((candidate) => candidate.code === item.colorCode);
      if (!color) {
        throw new UnprocessableEntityException({
          error: 'LOOK_COLOR_NOT_FOUND',
          message: `Sản phẩm ${item.productId} không có màu ${item.colorCode}.`,
        });
      }
      colorId = color.id;
    }
    return { productId: item.productId, colorId, sortOrder: index };
  });
}

/** Slug tu ten; trung thi them -2, -3... (bo do quan tri tao nhieu ten giong nhau). */
async function uniqueSlug(tx: Prisma.TransactionClient, base: string): Promise<string> {
  const taken = new Set(
    (
      await tx.look.findMany({
        where: { slug: { startsWith: base } },
        select: { slug: true },
      })
    ).map((row) => row.slug),
  );
  if (!taken.has(base)) return base;
  for (let n = 2; ; n += 1) {
    const candidate = `${base}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}
