import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import rules from '../curation/rules.json' with { type: 'json' };
import type { JsonObject, RawProductEnvelope } from '../src/contracts/raw-product.ts';
import {
  cleanPrice,
  extractAttributes,
  familyFor,
  normalizeSize,
} from '../src/curation/attributes.ts';
import { selectCatalog } from '../src/curation/select.ts';

function product(id: number, audience = 'nam', model = id): RawProductEnvelope {
  return {
    sourceVersion: 1,
    source: 'YODY',
    sourceProductId: String(id),
    sourceUrl: 'https://yody.vn/product/test-' + id,
    collectedAt: '2026-11-20',
    extraction: { kind: 'embedded-json', locator: 'test' },
    product: {
      status: true,
      name: 'Áo thử mẫu ' + id,
      category: { slug: 'ao-thun-' + audience },
      variants: [
        { code: 'DDO', name: 'Đỏ', hex: '#F00' },
        { code: 'DEN', name: 'ĐEN', hex: '#000' },
      ].flatMap((color) =>
        ['S', 'M'].map((size) => ({
          status: true,
          currency: 'VND',
          sku: ['ATM' + model, color.code, size].join('-'),
          color,
          size: { name: size },
          original_price: 49000,
          sale_price: 49000,
          images: [1, 2].map((i) => ({
            image_url: 'https://buggy.yodycdn.com/' + [id, color.code, i].join('-') + '.webp?w=640',
            position: i,
          })),
        })),
      ),
    },
  };
}

test('UC-03.1/AC6 chọn ổn định theo seed, bỏ mẫu gần trùng và không vượt trần nhóm', () => {
  const male = Array.from({ length: 80 }, (_, i) => product(1000 + i));
  const female = Array.from({ length: 15 }, (_, i) => product(2000 + i, 'nu'));
  const duplicate = product(3000, 'nam', 1000);
  const rows = [...male, ...female, duplicate];
  const first = selectCatalog(rows, 90);
  const second = selectCatalog([...rows].reverse(), 90);
  assert.deepEqual(first, second);
  assert.equal(first.stats.rejected['duplicate-or-near-duplicate'], 1);
  assert.equal(first.stats.byGroup['ao-thun/nam'], rules.quotas['ao-thun/nam'].max);
  assert.equal(first.stats.byGroup['ao-thun/nu'], female.length);
  assert.deepEqual(
    first.products[0]?.sizes.map(({ code }) => code),
    ['S', 'M'],
  );
});

test('UC-03.1/AC6 từ chối ma trận thiếu và ảnh lặp khác query', () => {
  const missingPair = product(1000);
  (missingPair.product.variants as JsonObject[]).pop();
  const repeatedPicture = product(1001);
  for (const variant of repeatedPicture.product.variants as JsonObject[]) {
    const set = variant.images as JsonObject[];
    set[1]!.image_url = String(set[0]!.image_url).replace('640', '960');
  }
  const good = product(1002);
  const { stats, products } = selectCatalog([missingPair, repeatedPicture, good]);
  assert.equal(stats.rejected['incomplete-color-size-matrix'], 1);
  assert.equal(stats.rejected['missing-color-images'], 1);
  assert.equal(products[0]?.sourceProductId, '1002');
  assert.match(products[0]!.images[0]!.url, /\?w=640$/u);
});

test('UC-03.4/AC7 chuẩn hoá cỡ, chất liệu, phom, màu và giá', () => {
  assert.equal(normalizeSize({ name: 'XXL' }, 'ao-thun')?.system, 'ALPHA');
  assert.equal(normalizeSize({ name: 'XXL' }, 'ao-thun')?.code, '2XL');
  assert.equal(normalizeSize({ name: '30' }, 'quan-dai')?.system, 'NUMERIC_WAIST');
  assert.equal(normalizeSize({ name: '30' }, 'ao-thun'), null);
  assert.equal(normalizeSize({ name: '', id: 0 }, 'mu')?.system, 'FREE');
  assert.equal(normalizeSize({ name: '', id: 0 }, 'that-lung'), null);
  assert.equal(familyFor('ĐEN 002'), 'den');
  assert.equal(familyFor('Họa tiết đỏ'), 'do');
  assert.deepEqual(
    extractAttributes({
      name: 'Áo form rộng cổ tròn',
      description: '<p>Thành phần 80% cotton và 20% polyester.</p><p>Dùng hàng ngày.</p>',
    }),
    {
      materials: ['Cotton', 'Polyester'],
      fit: 'OVERSIZE',
      occasions: ['HANG_NGAY'],
      styleDetails: ['CO_TRON'],
    },
  );
  assert.equal(extractAttributes({ name: 'Áo trơn' }).fit, null);
  assert.deepEqual(
    extractAttributes({
      name: 'Quần Denimlike Slimfit',
      description: '<p>Vải chính 98% cotton và 2% spandex.</p>',
    }),
    { materials: ['Cotton', 'Elastane'], fit: 'SLIM', occasions: [], styleDetails: [] },
  );
  assert.deepEqual(cleanPrice(49000, 49000, 'ao-thun'), {
    listPrice: '149000',
    priceRule: 'category-demo',
  });
  assert.deepEqual(cleanPrice(100000, 200000, 'ao-thun'), {
    listPrice: '200000',
    priceRule: 'original-discarded',
  });
  assert.deepEqual(cleanPrice(0, 150000, 'ao-thun'), {
    listPrice: '150000',
    priceRule: 'original-discarded',
  });
  assert.deepEqual(cleanPrice(200000, 0, 'ao-thun'), {
    listPrice: '200000',
    priceRule: 'sale-discarded',
  });
  assert.deepEqual(cleanPrice(200000, 149900.75, 'ao-thun'), {
    listPrice: '200000',
    salePrice: '149901',
    priceRule: 'sub-dong-rounded',
  });
});

test('UC-03.1/AC6 bộ catalog đã xuất có đủ nhóm, SKU, ma trận và hotlink theo màu', () => {
  const rows = readFileSync(new URL('../curation/catalog.jsonl', import.meta.url), 'utf8')
    .trim()
    .split(/\r?\n/u)
    .map((line) => JSON.parse(line));
  const copy = readFileSync(new URL('../curation/content.jsonl', import.meta.url), 'utf8')
    .trim()
    .split(/\r?\n/u)
    .map((line) => JSON.parse(line));
  const contentByKey = new Map(copy.map((row) => ['YODY:' + row.sourceProductId, row]));
  const groupCounts = new Map<string, number>();
  const skus = new Set<string>();
  assert.equal(rows.length, rules.count);
  assert.equal(contentByKey.size, rules.count);
  assert.equal(new Set(rows.map((row) => row.sourceKey)).size, rules.count);
  for (const row of rows) {
    const { audience, colors, sizes, sizeSystem, weightGrams } = row.attributes;
    const group = row.categorySlug + '/' + audience;
    groupCounts.set(group, (groupCounts.get(group) ?? 0) + 1);
    assert.equal(row.name, contentByKey.get(row.sourceKey)?.name);
    assert.equal(row.description, contentByKey.get(row.sourceKey)?.description);
    assert.equal(
      weightGrams,
      rules.categoryDefaults[row.categorySlug as keyof typeof rules.categoryDefaults].weightGrams,
    );
    assert.equal(row.variants.length, colors.length * sizes.length);
    assert.equal(
      new Set(
        row.variants.map(
          (v: { color: { code: string }; sizeCode: string }) => v.color.code + '/' + v.sizeCode,
        ),
      ).size,
      row.variants.length,
    );
    for (const size of sizes) assert.equal(size.system, sizeSystem);
    for (const color of colors) {
      assert.ok(
        row.images.filter((image: { colorCode: string }) => image.colorCode === color.code)
          .length >= rules.minImagesPerColor,
      );
    }
    for (const { url } of row.images) assert.equal(new URL(url).hostname, 'buggy.yodycdn.com');
    for (const variant of row.variants) {
      assert.ok(!skus.has(variant.sku));
      skus.add(variant.sku);
      assert.match(variant.listPrice, /^[1-9]\d*$/u);
      if (variant.salePrice) assert.ok(Number(variant.salePrice) < Number(variant.listPrice));
    }
  }
  for (const [group, quota] of Object.entries(rules.quotas)) {
    assert.ok((groupCounts.get(group) ?? 0) >= quota.target);
    assert.ok(groupCounts.get(group)! <= quota.max);
  }
});
