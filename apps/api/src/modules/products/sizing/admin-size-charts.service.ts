import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import type { PageQuery } from '../../../common/pagination/page.query.js';
import { skipOf, toPage } from '../../../common/pagination/page.response.js';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../infra/prisma/prisma.service.js';
import type {
  AdminChartOptions,
  AdminChartPage,
  AdminSizeChartResponse,
  ChartProductPage,
  UpdateSizeChartDto,
  WriteSizeChartDto,
} from './admin-size-chart.dto.js';
import { chartInclude, chartResponse } from './chart.js';

type AdminChartRow = Prisma.SizeChartGetPayload<{ include: typeof chartInclude }>;

function adminResponse(chart: AdminChartRow): AdminSizeChartResponse {
  return {
    ...chartResponse(chart),
    categoryId: chart.categoryId,
    isActive: chart.isActive,
    version: chart.version,
  };
}

function translatedWriteError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') throw new ConflictException('Danh mục đã có bảng cỡ mặc định.');
    if (error.code === 'P2003')
      throw new BadRequestException('Danh mục, cỡ hoặc loại số đo không tồn tại.');
  }
  throw error;
}

function chartData({ name, categoryId, fit, note, isActive }: WriteSizeChartDto) {
  return { name, categoryId: categoryId ?? null, fit, note: note?.trim() || null, isActive };
}

function validateCells(entries: WriteSizeChartDto['entries']): void {
  const keys = new Set<string>();
  for (const { sizeId, measurementCode, minValue, maxValue } of entries) {
    if (minValue > maxValue)
      throw new BadRequestException('Số đo nhỏ nhất phải nhỏ hơn hoặc bằng số đo lớn nhất.');
    const key = `${sizeId}/${measurementCode}`;
    if (keys.has(key))
      throw new BadRequestException('Mỗi cỡ chỉ có một khoảng cho một loại số đo.');
    keys.add(key);
  }
}

@Injectable()
export class AdminSizeChartsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: PageQuery): Promise<AdminChartPage> {
    const [rows, total] = await this.prisma.$transaction(
      [
        this.prisma.sizeChart.findMany({
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          select: { id: true, name: true, isActive: true, fit: true },
          skip: skipOf(query),
          take: query.pageSize,
        }),
        this.prisma.sizeChart.count(),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return toPage(rows, total, query);
  }

  async options(): Promise<AdminChartOptions> {
    const [categories, sizes, measurements] = await Promise.all([
      this.prisma.category.findMany({
        orderBy: [{ name: 'asc' }, { slug: 'asc' }],
        select: { id: true, name: true, slug: true, defaultSizeChart: { select: { id: true } } },
      }),
      this.prisma.size.findMany({
        orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
        select: { id: true, code: true, system: true, sortOrder: true },
      }),
      this.prisma.measurementType.findMany({ orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }] }),
    ]);
    return {
      categories: categories.map(({ id, name, slug, defaultSizeChart }) => ({
        id,
        name,
        slug,
        defaultSizeChartId: defaultSizeChart?.id ?? null,
      })),
      sizes,
      measurements,
    };
  }

  async get(id: string): Promise<AdminSizeChartResponse> {
    const chart = await this.prisma.sizeChart.findUnique({ where: { id }, include: chartInclude });
    if (!chart) throw new NotFoundException('Không tìm thấy bảng cỡ.');
    return adminResponse(chart);
  }

  async create(input: WriteSizeChartDto): Promise<AdminSizeChartResponse> {
    validateCells(input.entries);
    try {
      const chart = await this.prisma.sizeChart.create({
        data: { ...chartData(input), entries: { createMany: { data: input.entries } } },
        include: chartInclude,
      });
      return adminResponse(chart);
    } catch (error) {
      return translatedWriteError(error);
    }
  }

  async update(id: string, input: UpdateSizeChartDto): Promise<AdminSizeChartResponse> {
    validateCells(input.entries);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const updated = await tx.sizeChart.updateMany({
          where: { id, version: input.version },
          data: { ...chartData(input), version: { increment: 1 } },
        });
        if (!updated.count) {
          if (!(await tx.sizeChart.findUnique({ where: { id }, select: { id: true } }))) {
            throw new NotFoundException('Không tìm thấy bảng cỡ.');
          }
          throw new ConflictException('Bảng cỡ đã thay đổi. Tải lại trước khi lưu.');
        }
        await tx.sizeChartEntry.deleteMany({ where: { sizeChartId: id } });
        await tx.sizeChartEntry.createMany({
          data: input.entries.map((cell) => ({ ...cell, sizeChartId: id })),
        });
        const updatedChart = await tx.sizeChart.findUniqueOrThrow({
          where: { id },
          include: chartInclude,
        });
        return adminResponse(updatedChart);
      });
    } catch (error) {
      return translatedWriteError(error);
    }
  }

  async duplicate(id: string): Promise<AdminSizeChartResponse> {
    const source = await this.get(id);
    return this.create({
      name: `${source.name.slice(0, 108)} (bản sao)`,
      fit: source.fit,
      note: source.note,
      isActive: false,
      entries: source.entries,
    });
  }

  async products(id: string, query: PageQuery): Promise<ChartProductPage> {
    return this.prisma.$transaction(
      async (tx) => {
        const chart = await tx.sizeChart.findUnique({
          where: { id },
          select: {
            isActive: true,
            categoryId: true,
            entries: { select: { sizeId: true }, distinct: ['sizeId'] },
          },
        });
        if (!chart) throw new NotFoundException('Không tìm thấy bảng cỡ.');
        const where: Prisma.ProductWhereInput = {
          OR: [
            { sizeChartId: id },
            ...(chart.isActive && chart.categoryId
              ? [
                  {
                    categoryId: chart.categoryId,
                    variants: {
                      some: {
                        isActive: true,
                        sizeId: { in: chart.entries.map(({ sizeId }) => sizeId) },
                      },
                    },
                    OR: [{ sizeChartId: null }, { sizeChart: { isActive: false } }],
                  },
                ]
              : []),
          ],
        };
        const [rows, total] = await Promise.all([
          tx.product.findMany({
            where,
            orderBy: [{ name: 'asc' }, { id: 'asc' }],
            skip: skipOf(query),
            take: query.pageSize,
            select: { id: true, name: true, sizeChartId: true },
          }),
          tx.product.count({ where }),
        ]);
        return toPage(
          rows.map((row) => ({ ...row, inherited: row.sizeChartId !== id })),
          total,
          query,
        );
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async assign(productId: string, sizeChartId: string | null): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const product = await tx.product.findUnique({
        where: { id: productId },
        select: { variants: { where: { isActive: true }, select: { sizeId: true } } },
      });
      if (!product) throw new NotFoundException('Không tìm thấy sản phẩm.');
      if (sizeChartId) {
        const chart = await tx.sizeChart.findUnique({
          where: { id: sizeChartId },
          select: {
            isActive: true,
            entries: {
              where: { sizeId: { in: product.variants.map(({ sizeId }) => sizeId) } },
              take: 1,
            },
          },
        });
        if (!chart) throw new NotFoundException('Không tìm thấy bảng cỡ.');
        if (!chart.isActive || !chart.entries.length) {
          throw new BadRequestException(
            'Cần bảng đang hoạt động và có ít nhất một cỡ trùng cỡ đang bán.',
          );
        }
      }
      await tx.product.update({
        where: { id: productId },
        data: { sizeChartId, sizeChartManagedByAdmin: true },
      });
    });
  }
}
