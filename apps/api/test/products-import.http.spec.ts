import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  type CuratedRow,
  DEMO_STOCK,
  importCuratedCatalog,
} from '../scripts/import-curated-catalog.js';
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
function curatedRow(id: string, skuPrefix = 'YODY-T' + id): CuratedRow {
  const colors = [
    { code: 'yody-t' + id + 'a', name: 'Xám chì', hex: '#55555' + id.slice(-1) },
    { code: 'yody-t' + id + 'b', name: 'Be', hex: '#F5F5D' + id.slice(-1) },
  ];
  const sizes = [
    { code: 'M', system: 'ALPHA', sortOrder: 30 },
    { code: '2XL', system: 'ALPHA', sortOrder: 60 },
  ];
  return {
    sourceKey: 'YODY:' + id,
    name: 'Polo thử ' + id,
    description: 'Mô tả đã biên tập ' + id,
    categorySlug: 'ao-thun',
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
    const row = curatedRow('11');
    await expect(importCuratedCatalog(t.prisma, service, [row], false)).resolves.toMatchObject({
      mode: 'dry-run',
      existingSkus: 0,
    });
    const sku = row.variants[0]!.sku;
    expect(await t.prisma.productVariant.findUnique({ where: { sku } })).toBeNull();
    const expected = {
      products: 1,
      active: 1,
      variants: row.variants.length,
      images: row.images.length,
    };
    await expect(importCuratedCatalog(t.prisma, service, [row], true)).resolves.toMatchObject({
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
    await expect(importCuratedCatalog(t.prisma, service, [row], true)).resolves.toMatchObject({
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
      images: row.images,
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
  });

  it('UC-03.1/AC7 nạp lên DB đã có hàng cũ: cập nhật món trùng SKU, ẩn hàng cũ còn lại, giữ hàng admin tạo', async () => {
    // Lan cao cu cung dung ma mau yody-*, nen mon trung SKU trung ca mau va co (45/45 tren du lieu that).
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
