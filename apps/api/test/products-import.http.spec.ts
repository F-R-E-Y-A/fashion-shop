import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { seedSizing } from '../prisma/seed/sizing.seed.js';
import {
  type CuratedRow,
  DEMO_STOCK,
  importCuratedCatalog,
  targetOf,
} from '../scripts/import-curated-catalog.js';
import { shopSku, toShopCodes } from '../src/modules/products/import/catalog-codes.js';
import type { ImportProductRow } from '../src/modules/products/index.js';
import { ProductsService } from '../src/modules/products/index.js';
import { PRODUCTS, skuOf } from './fixtures/catalog-products.js';
import { createTestApp, type TestApp } from './helpers/create-test-app.js';
import { resetDatabase } from './helpers/db.js';

function makeRow(tag: string, overrides: Partial<ImportProductRow> = {}): ImportProductRow {
  return {
    sourceKey: `test:${tag}`,
    name: `Áo thử ${tag}`,
    categorySlug: 'ao-thun',
    images: [{ url: `https://example.test/${tag}.jpg` }],
    variants: [
      {
        sku: `IMPORT-${tag}-DEN-M`,
        color: { code: 'den', name: 'Đen' },
        sizeCode: 'M',
        listPrice: '100000',
      },
    ],
    ...overrides,
  };
}

/** Mot dong catalog FREYA thu nho: du lieu that khong nam trong Git, chi o may nap. */
function curatedRow(
  id: string,
  skuPrefix = 'YODY-T' + id,
  shape: { name?: string; categorySlug?: string; sizes?: CuratedRow['attributes']['sizes'] } = {},
): CuratedRow {
  const colors = [
    { code: 'yody-t' + id + 'a', name: 'Xám chì', hex: '#55555' + id.slice(-1) },
    { code: 'yody-t' + id + 'b', name: 'Be', hex: '#F5F5D' + id.slice(-1) },
  ];
  const sizes = shape.sizes ?? [
    { code: 'M', system: 'ALPHA', sortOrder: 30 },
    { code: '2XL', system: 'ALPHA', sortOrder: 60 },
  ];
  return {
    sourceKey: 'YODY:' + id,
    name: shape.name ?? 'Polo thử ' + id,
    description: 'Mô tả đã biên tập ' + id,
    categorySlug: shape.categorySlug ?? 'ao-thun',
    material: 'Cotton',
    attributes: {
      source: { provider: 'YODY', productId: id, url: 'https://example.test/' + id, runId: 't' },
      sizes,
    },
    images: colors.map((color) => ({
      url: 'https://example.test/' + color.code + '.webp',
      colorCode: color.code,
      alt: 'Polo thử ' + id + ' – ' + color.name,
    })),
    variants: colors.flatMap((color) =>
      sizes.map((size) => ({
        sku: skuPrefix + '-' + color.code.slice(-1).toUpperCase() + '-' + size.code,
        color,
        sizeCode: size.code,
        listPrice: '149000',
      })),
    ),
  };
}

describe('ProductsService.importProducts — M2', () => {
  let t: TestApp;
  let service: ProductsService;

  beforeAll(async () => {
    t = await createTestApp();
    service = t.app.get(ProductsService);
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
  });
  afterAll(async () => {
    await t.close();
  });

  it('UC-03.4/AC7 nạp và nạp lại dữ liệu đã chọn, giữ SKU và ảnh đúng màu trên HTTP', async () => {
    const source = curatedRow('11');
    // Tep nguon giu ma YODY; DB va API chi thay ma cua shop (ADR-216).
    const row = toShopCodes(source) as CuratedRow;
    await expect(importCuratedCatalog(t.prisma, service, [source], false)).resolves.toMatchObject({
      mode: 'dry-run',
      existingSkus: 0,
    });
    const sku = row.variants[0]!.sku;
    expect(sku).toBe('FRY-T11-A-M');
    expect(await t.prisma.productVariant.findUnique({ where: { sku } })).toBeNull();
    const expected = {
      products: 1,
      active: 1,
      variants: row.variants.length,
      images: row.images.length,
    };
    await expect(importCuratedCatalog(t.prisma, service, [source], true)).resolves.toMatchObject({
      created: 1,
      persisted: expected,
    });
    const before = await t.prisma.productVariant.findUniqueOrThrow({
      where: { sku },
      include: { product: true },
    });
    expect(before.product.attributes).toMatchObject(row.attributes);
    const skus = { in: row.variants.map((variant) => variant.sku) };
    const stock = () => t.prisma.inventory.findMany({ where: { productVariant: { sku: skus } } });
    expect((await stock()).map((item) => item.quantityOnHand)).toEqual(
      row.variants.map(() => DEMO_STOCK),
    );
    // Da ban bot: nap lai khong duoc dat ton ve so ban dau.
    await t.prisma.inventory.update({
      where: { productVariantId: before.id },
      data: { quantityOnHand: 3 },
    });
    const colors = [...new Map(row.variants.map(({ color }) => [color!.code, color!])).values()];
    const [firstColor, otherColor] = colors;
    await t.prisma.color.update({
      where: { code: firstColor!.code },
      data: { name: 'White 004', hex: otherColor!.hex },
    });
    await expect(importCuratedCatalog(t.prisma, service, [source], true)).resolves.toMatchObject({
      updated: 1,
      persisted: expected,
    });
    expect(await t.prisma.productVariant.findUnique({ where: { sku } })).toMatchObject({
      id: before.id,
      productId: before.productId,
    });
    expect(
      (await stock()).find((item) => item.productVariantId === before.id)?.quantityOnHand,
    ).toBe(3);
    const detail = await t.http.get('/api/products/' + before.product.slug).expect(200);
    expect(detail.body).toMatchObject({
      name: row.name,
      description: row.description,
      material: row.material ?? null,
      images: row.images.map((image) => ({ ...image, kind: null })),
    });
    expect(detail.body.variants).toHaveLength(row.variants.length);
    expect(detail.body.variants).toContainEqual(expect.objectContaining({ sizeCode: '2XL' }));
    expect(detail.body.colors).toHaveLength(colors.length);
    expect(detail.body.colors).toEqual(
      expect.arrayContaining(colors.map((color) => expect.objectContaining(color))),
    );
    expect(await t.prisma.color.findUnique({ where: { code: firstColor!.code } })).toMatchObject({
      id: before.colorId,
      name: firstColor!.name,
      hex: firstColor!.hex,
    });
    expect(await t.prisma.color.count({ where: { code: { startsWith: 'yody-' } } })).toBe(0);
    expect(await t.prisma.productVariant.count({ where: { sku: { startsWith: 'YODY-' } } })).toBe(
      0,
    );
  });

  it('ADR-216 nạp mã nguồn trùng màu chuẩn thì gộp vào màu seed, món mới nhận số hiệu max + 1, dáng và dịp theo luật', async () => {
    const source = curatedRow('21', undefined, { name: 'Sơ mi nam phom ôm thử 21' });
    source.attributes.style = 'so-mi';
    source.attributes.occasions = ['HANG_NGAY'];
    source.attributes.colors = [{ code: 'yody-den', name: 'Đen nguồn' }];
    source.variants = source.variants.map((variant, index) =>
      index < 2
        ? { ...variant, color: { code: 'yody-den', name: 'Đen nguồn', hex: '#000000' } }
        : variant,
    );
    source.images[0]!.colorCode = 'yody-den';
    const seedBlack = await t.prisma.color.findUniqueOrThrow({ where: { code: 'den' } });
    const maxBefore = (await t.prisma.product.aggregate({ _max: { styleNumber: true } }))._max
      .styleNumber!;

    await importCuratedCatalog(t.prisma, service, [source], true);

    const variant = await t.prisma.productVariant.findUniqueOrThrow({
      where: { sku: shopSku(source.variants[0]!.sku) },
      include: {
        color: true,
        product: { include: { occasions: { include: { occasion: true } } } },
      },
    });
    expect(variant.color).toMatchObject({
      id: seedBlack.id,
      name: seedBlack.name,
      hex: seedBlack.hex,
    });
    expect(await t.prisma.color.findUnique({ where: { code: 'yody-den' } })).toBeNull();
    expect(variant.product).toMatchObject({
      styleNumber: maxBefore + 1,
      fit: 'SLIM',
      fitSource: 'RULE',
      attributes: expect.objectContaining({ colors: [{ code: 'den', name: 'Đen nguồn' }] }),
    });
    expect(
      variant.product.occasions
        .map(({ occasion, source: from }) => `${occasion.code}:${from}`)
        .sort(),
    ).toEqual(['CONG_SO:RULE', 'HANG_NGAY:CRAWL']);

    // Quan tri sua dang va dip: nap lai khong ghi de, so hieu giu nguyen.
    await t.prisma.product.update({
      where: { id: variant.productId },
      data: { fit: 'RELAXED', fitSource: 'ADMIN', adminContentFields: ['fit', 'occasions'] },
    });
    await t.prisma.productOccasion.deleteMany({ where: { productId: variant.productId } });
    await importCuratedCatalog(t.prisma, service, [source], true);
    expect(
      await t.prisma.product.findUniqueOrThrow({
        where: { id: variant.productId },
        include: { occasions: true },
      }),
    ).toMatchObject({
      styleNumber: maxBefore + 1,
      fit: 'RELAXED',
      fitSource: 'ADMIN',
      occasions: [],
    });
  });

  it('UC-03.1/AC7 nạp lên DB đã có hàng cũ: cập nhật món trùng SKU, ẩn hàng cũ còn lại, giữ hàng admin tạo', async () => {
    // Lan cao cu cung dung ma mau nguon, nen mon trung SKU trung ca mau va co (45/45 tren du lieu
    // that); ca hai duong nap doi ma mau sang ma cua shop nen van khop (ADR-216).
    const shared = curatedRow('12', 'IMPORT-legacy');
    shared.variants = shared.variants.slice(0, 1);
    shared.attributes.sizes = shared.attributes.sizes.slice(0, 1);
    shared.images = shared.images.slice(0, 1);
    const [first] = shared.variants;
    const legacy = (
      await service.importProducts([
        makeRow('legacy', {
          variants: [{ ...first!, color: { code: first!.color!.code, name: 'Xám' } }],
        }),
      ])
    )[0];
    if (legacy?.status !== 'created') throw new Error('Thiếu hàng cũ');
    // Hang cu da co dong ton bang 0: lenh khong tu bo sung, chi bao lai.
    await t.prisma.inventory.create({
      data: {
        productVariantId: (
          await t.prisma.productVariant.findUniqueOrThrow({ where: { sku: first!.sku } })
        ).id,
        quantityOnHand: 0,
      },
    });
    const custom = await t.prisma.product.findFirstOrThrow({ where: { isActive: true } });
    await t.prisma.product.update({ where: { id: custom.id }, data: { isCustom: true } });
    const others = await t.prisma.product.count({
      where: { isActive: true, isCustom: false, id: { not: legacy.productId } },
    });

    await expect(
      importCuratedCatalog(t.prisma, service, [shared, curatedRow('13')], true, {
        hideOthers: true,
      }),
    ).resolves.toMatchObject({ created: 1, updated: 1, hidden: others, soldOut: 1 });
    expect(
      await t.prisma.product.findUniqueOrThrow({ where: { id: legacy.productId } }),
    ).toMatchObject({ name: shared.name, isActive: true });
    expect(await t.prisma.product.count({ where: { isActive: true } })).toBe(3);
    expect(await t.prisma.product.findUniqueOrThrow({ where: { id: custom.id } })).toMatchObject({
      isActive: true,
    });
    // Hang cu chi ngung ban, admin bat lai duoc: khong xoa, don cu van tro toi.
    expect(await t.prisma.product.count({ where: { adminDisabled: true } })).toBe(others);
  });

  it('UC-03.5 nạp catalog đặt cỡ số là số eo (sửa cả cỡ đã tạo sai) và gắn bảng cỡ quần nữ', async () => {
    await seedSizing(t.prisma);
    // Lan nap truoc ban sua tao co 33 voi he mac dinh ALPHA.
    await t.prisma.size.upsert({
      where: { code: '33' },
      create: { code: '33', sortOrder: 233, system: 'ALPHA' },
      update: { system: 'ALPHA' },
    });
    const women = curatedRow('15', undefined, {
      name: 'Quần dài nữ thử 15',
      categorySlug: 'quan-dai',
      sizes: [
        { code: 'S', system: 'ALPHA', sortOrder: 20 },
        { code: 'M', system: 'ALPHA', sortOrder: 30 },
      ],
    });
    const jeans = curatedRow('16', undefined, {
      name: 'Quần jeans nam thử 16',
      categorySlug: 'quan-dai',
      sizes: [
        { code: '27', system: 'NUMERIC_WAIST', sortOrder: 227 },
        { code: '33', system: 'NUMERIC_WAIST', sortOrder: 233 },
      ],
    });
    await importCuratedCatalog(t.prisma, service, [women, jeans], true);

    const sizes = await t.prisma.size.findMany({ where: { code: { in: ['27', '33', 'S'] } } });
    expect(Object.fromEntries(sizes.map(({ code, system }) => [code, system]))).toEqual({
      '27': 'NUMERIC_WAIST',
      '33': 'NUMERIC_WAIST',
      S: 'ALPHA',
    });
    const chart = await t.prisma.sizeChart.findFirstOrThrow({
      where: { name: 'Quần dài nữ regular' },
    });
    const product = await t.prisma.productVariant.findUniqueOrThrow({
      where: { sku: shopSku(women.variants[0]!.sku) },
      select: { product: { select: { sizeChartId: true } } },
    });
    expect(product.product.sizeChartId).toBe(chart.id);
  });

  it('UC-03.1/AC7 nạp lại sau khi admin ngừng bán, tự quản ảnh, tắt biến thể: không báo lệch, vẫn ẩn hàng cũ', async () => {
    const disabledRow = curatedRow('17');
    const mediaRow = curatedRow('18');
    const offRow = curatedRow('19');
    const rows = [disabledRow, mediaRow, offRow];
    await importCuratedCatalog(t.prisma, service, rows, true);
    const productOf = async (row: CuratedRow) =>
      (
        await t.prisma.productVariant.findUniqueOrThrow({
          where: { sku: shopSku(row.variants[0]!.sku) },
          select: { productId: true },
        })
      ).productId;
    const disabledId = await productOf(disabledRow);
    const mediaId = await productOf(mediaRow);
    const offId = await productOf(offRow);
    await t.prisma.product.update({
      where: { id: disabledId },
      data: { adminDisabled: true, isActive: false },
    });
    await t.prisma.product.update({
      where: { id: mediaId },
      data: { imagesManagedByAdmin: true },
    });
    await t.prisma.productImage.deleteMany({ where: { productId: mediaId, sortOrder: 1 } });
    const offSku = shopSku(mediaRow.variants[1]!.sku);
    await t.prisma.productVariant.update({
      where: { sku: offSku },
      data: { isActive: false, adminManagedFields: ['isActive'] },
    });
    // Admin tat het bien the: san pham tu ngung hien, nhung khong phai loi nap.
    await t.prisma.productVariant.updateMany({
      where: { productId: offId },
      data: { isActive: false, adminManagedFields: ['isActive'] },
    });
    const others = await t.prisma.product.count({
      where: { isCustom: false, adminDisabled: false, id: { notIn: [disabledId, mediaId, offId] } },
    });

    await expect(
      importCuratedCatalog(t.prisma, service, rows, true, { hideOthers: true }),
    ).resolves.toMatchObject({
      updated: 3,
      hidden: others,
      keptByAdmin: { disabled: 1, images: 1, variantsOff: 1 + offRow.variants.length },
    });
    expect(await t.prisma.product.findUniqueOrThrow({ where: { id: disabledId } })).toMatchObject({
      adminDisabled: true,
      isActive: false,
    });
    expect(await t.prisma.productImage.count({ where: { productId: mediaId } })).toBe(1);
    expect(
      await t.prisma.productVariant.findUniqueOrThrow({ where: { sku: offSku } }),
    ).toMatchObject({ isActive: false });
    expect(await t.prisma.product.findUniqueOrThrow({ where: { id: offId } })).toMatchObject({
      isActive: false,
    });
    expect(await t.prisma.product.count({ where: { isActive: true, isCustom: false } })).toBe(1);
  });

  it('lệnh nạp nhận DB dev fashion_shop, chặn DB kiểm thử và DB ở xa thiếu --remote', () => {
    const url = (host: string, db: string) => `postgresql://u:p@${host}:5432/${db}?schema=public`;
    expect(targetOf(url('localhost', 'fashion_shop'), false)).toMatchObject({
      database: 'fashion_shop',
      local: true,
    });
    expect(targetOf(url('127.0.0.1', 'fashion_shop_l9'), false).database).toBe('fashion_shop_l9');
    expect(() => targetOf(url('localhost', 'fashion_shop_test'), false)).toThrow('*_test');
    expect(() => targetOf(url('localhost', 'other'), false)).toThrow('localhost');
    expect(() => targetOf(url('db.example.test', 'fashion_shop'), false)).toThrow('--remote');
    expect(targetOf(url('db.example.test', 'fashion_shop'), true).url).toContain('sslmode=require');
  });

  it('ADR-216 hai lần nạp song song tạo món mới nhận hai số hiệu liền nhau, không trùng', async () => {
    const maxBefore = (await t.prisma.product.aggregate({ _max: { styleNumber: true } }))._max
      .styleNumber!;
    const results = await Promise.all(
      ['song-song-1', 'song-song-2', 'song-song-3'].map((tag) =>
        service.importProducts([makeRow(tag)]),
      ),
    );
    const ids = results.map(([r]) => (r?.status === 'created' ? r.productId : 'loi'));
    const numbers = (
      await t.prisma.product.findMany({ where: { id: { in: ids } }, select: { styleNumber: true } })
    )
      .map((p) => p.styleNumber!)
      .sort((a, b) => a - b);
    expect(numbers).toEqual([maxBefore + 1, maxBefore + 2, maxBefore + 3]);
  });

  it('chạy lại cùng SKU: created rồi updated, giữ id và slug', async () => {
    const countBefore = await t.prisma.product.count();
    const first = (await service.importProducts([makeRow('repeat')]))[0];
    if (!first || first.status !== 'created') throw new Error('Import đầu tiên phải tạo');

    const second = (await service.importProducts([makeRow('repeat', { name: 'Tên đã đổi' })]))[0];
    expect(second).toMatchObject({
      status: 'updated',
      productId: first.productId,
      slug: first.slug,
    });
    expect(await t.prisma.product.count()).toBe(countBefore + 1);
    expect((await t.prisma.product.findUnique({ where: { id: first.productId } }))?.name).toBe(
      'Tên đã đổi',
    );
  });

  it('ẩn sản phẩm chưa có ảnh và tự hiển thị lại sau khi có ảnh thật', async () => {
    const first = (await service.importProducts([makeRow('no-image', { images: [] })]))[0];
    if (!first || first.status !== 'created') throw new Error('Import thiếu ảnh phải tạo bản ghi');
    expect((await t.prisma.product.findUnique({ where: { id: first.productId } }))?.isActive).toBe(
      false,
    );

    const updated = (
      await service.importProducts([
        makeRow('no-image', { images: [{ url: 'https://cdn.test/real.jpg' }] }),
      ])
    )[0];
    expect(updated).toMatchObject({ status: 'updated', productId: first.productId });
    expect((await t.prisma.product.findUnique({ where: { id: first.productId } }))?.isActive).toBe(
      true,
    );
  });

  it('dòng danh mục cha thất bại, hai dòng bên cạnh vẫn vào đúng thứ tự', async () => {
    const result = await service.importProducts([
      makeRow('first'),
      makeRow('bad-category', { categorySlug: 'ao' }),
      makeRow('last'),
    ]);
    expect(result.map((item) => item.status)).toEqual(['created', 'failed', 'created']);
    expect(result[1]).toMatchObject({
      sourceKey: 'test:bad-category',
      reason: 'CATEGORY_NOT_FOUND',
    });
  });

  it('biến thể vắng ở lần nạp sau chỉ bị tắt, không bị xóa', async () => {
    const extra = {
      sku: 'IMPORT-variants-TRANG-M',
      color: { code: 'trang', name: 'Trắng' },
      sizeCode: 'M',
      listPrice: '100000',
    };
    const full = makeRow('variants');
    full.variants.push(extra);
    await service.importProducts([full]);
    await service.importProducts([{ ...full, variants: full.variants.slice(0, 1) }]);
    const old = await t.prisma.productVariant.findUnique({ where: { sku: extra.sku } });
    expect(old).not.toBeNull();
    expect(old?.isActive).toBe(false);
  });

  it('hai SKU thuộc hai sản phẩm khác nhau trả SKU_CONFLICT', async () => {
    const first = PRODUCTS[0];
    const second = PRODUCTS[1];
    const row = makeRow('conflict', {
      variants: [
        {
          sku: skuOf(first, first.colors[0], first.sizes[0]),
          color: { code: 'den', name: 'Đen' },
          sizeCode: 'M',
          listPrice: '100000',
        },
        {
          sku: skuOf(second, second.colors[0], second.sizes[0]),
          color: { code: 'trang', name: 'Trắng' },
          sizeCode: 'M',
          listPrice: '100000',
        },
      ],
    });
    expect((await service.importProducts([row]))[0]).toMatchObject({
      status: 'failed',
      reason: 'SKU_CONFLICT',
    });
  });

  it('cỡ chưa seed trả SIZE_NOT_FOUND', async () => {
    const row = makeRow('size');
    const variant = row.variants[0];
    if (!variant) throw new Error('Fixture thiếu biến thể');
    variant.sizeCode = 'XXXL';
    expect((await service.importProducts([row]))[0]).toMatchObject({
      status: 'failed',
      reason: 'SIZE_NOT_FOUND',
    });
  });

  it('ảnh có colorCode ngoài biến thể thành ảnh chung', async () => {
    const row = makeRow('image', {
      images: [{ url: 'https://example.test/image.jpg', colorCode: 'khong-co' }],
    });
    const result = (await service.importProducts([row]))[0];
    if (!result || result.status !== 'created') throw new Error('Dòng phải được tạo');
    const image = await t.prisma.productImage.findUnique({
      where: { productId_sortOrder: { productId: result.productId, sortOrder: 0 } },
    });
    expect(image?.colorId).toBeNull();
  });

  it('brand và color đã có giữ tên và hex trong DB', async () => {
    const brandBefore = await t.prisma.brand.findUnique({ where: { slug: 'freya-basic' } });
    const colorBefore = await t.prisma.color.findUnique({ where: { code: 'den' } });
    const row = makeRow('names', {
      brand: { slug: 'freya-basic', name: 'Tên không được ghi đè' },
      variants: [
        {
          sku: 'IMPORT-names-DEN-M',
          color: { code: 'den', name: 'Tên mới', hex: '#ABCDEF' },
          sizeCode: 'M',
          listPrice: '100000',
        },
      ],
    });
    expect((await service.importProducts([row]))[0]?.status).toBe('created');
    expect(await t.prisma.brand.findUnique({ where: { slug: 'freya-basic' } })).toMatchObject({
      name: brandBefore?.name,
    });
    expect(await t.prisma.color.findUnique({ where: { code: 'den' } })).toMatchObject({
      name: colorBefore?.name,
      hex: colorBefore?.hex,
    });
  });

  it('nạp lại cập nhật priceFrom và xóa ảnh thừa theo sortOrder', async () => {
    const row = makeRow('reconcile', {
      images: [
        { url: 'https://example.test/old-0.jpg' },
        { url: 'https://example.test/old-1.jpg' },
      ],
      variants: [
        {
          sku: 'IMPORT-reconcile-DEN-M',
          color: { code: 'den', name: 'Đen' },
          sizeCode: 'M',
          listPrice: '200000',
          salePrice: '150000',
        },
      ],
    });
    const created = (await service.importProducts([row]))[0];
    if (!created || created.status !== 'created') throw new Error('Dòng phải được tạo');

    const firstVariant = row.variants[0];
    if (!firstVariant) throw new Error('Fixture thiếu biến thể');
    const updated: ImportProductRow = {
      ...row,
      images: [{ url: 'https://example.test/new-0.jpg' }],
      variants: [{ ...firstVariant, listPrice: '220000', salePrice: undefined }],
    };
    expect((await service.importProducts([updated]))[0]?.status).toBe('updated');
    const product = await t.prisma.product.findUnique({ where: { id: created.productId } });
    const images = await t.prisma.productImage.findMany({
      where: { productId: created.productId },
    });
    expect(Number(product?.priceFrom)).toBe(220000);
    expect(images).toHaveLength(1);
    expect(images[0]?.url).toBe('https://example.test/new-0.jpg');
  });

  it('UC-04.3/AC38 BUG-032 giá hợp nhất bằng nhau (giá niêm yết admin = giá giảm nguồn): giữ cặp giá DB, không dừng lô', async () => {
    const sku = 'IMPORT-equal-price-DEN-M';
    const row = makeRow('equal-price', {
      variants: [
        {
          sku,
          color: { code: 'den', name: 'Đen' },
          sizeCode: 'M',
          listPrice: '200000',
          salePrice: '150000',
        },
      ],
    });
    expect((await service.importProducts([row]))[0]?.status).toBe('created');
    // Admin hạ giá niêm yết còn 160.000 (vẫn lớn hơn giá giảm 150.000 đang có trong DB).
    await t.prisma.productVariant.update({
      where: { sku },
      data: { listPrice: '160000', adminManagedFields: ['listPrice'] },
    });

    // Nguồn đổi giá giảm thành 160.000, hợp lệ với giá niêm yết nguồn 200.000; ghép với giá niêm
    // yết của admin thành cặp 160.000 / 160.000, phạm CHECK sale_price < list_price.
    const next: ImportProductRow = {
      ...row,
      variants: [{ ...row.variants[0]!, salePrice: '160000' }],
    };
    const results = await service.importProducts([next, makeRow('after-equal-price')]);

    expect(results.map((result) => result.status)).toEqual(['updated', 'created']);
    const variant = await t.prisma.productVariant.findUniqueOrThrow({ where: { sku } });
    expect(Number(variant.listPrice)).toBe(160000);
    expect(Number(variant.salePrice)).toBe(150000);
    expect(variant.adminManagedFields).toEqual(['listPrice']);
  });

  it('PH-01 nạp dữ liệu ghi audience từ slug danh mục nguồn, nạp lại thì cập nhật theo nguồn', async () => {
    const fromSource = (slug: string): ImportProductRow =>
      makeRow('audience', { attributes: { originalValues: { category: { slug } } } });
    const audienceOf = async (id: string) =>
      (await t.prisma.product.findUnique({ where: { id } }))?.audience;

    const first = (await service.importProducts([fromSource('ao-polo-nu')]))[0];
    if (!first || first.status !== 'created') throw new Error('Dòng phải được tạo');
    expect(await audienceOf(first.productId)).toBe('nu');

    expect((await service.importProducts([fromSource('ao-polo-nam')]))[0]?.status).toBe('updated');
    expect(await audienceOf(first.productId)).toBe('nam');
  });

  it('PH-01 dòng không có attributes và tên không nói đối tượng thì audience là null', async () => {
    const first = (await service.importProducts([makeRow('trung-tinh')]))[0];
    if (!first || first.status !== 'created') throw new Error('Dòng phải được tạo');
    const product = await t.prisma.product.findUnique({ where: { id: first.productId } });
    expect(product?.audience).toBeNull();
  });
});
