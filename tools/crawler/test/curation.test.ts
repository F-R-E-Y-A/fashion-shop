import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

import rules from '../curation/rules.json' with { type: 'json' };
import type { JsonObject, RawProductEnvelope } from '../src/contracts/raw-product.ts';
import {
  cleanPrice,
  extractAttributes,
  familyFor,
  normalizeSize,
} from '../src/curation/attributes.ts';
import { curateColorPalette } from '../src/curation/color-palette.ts';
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

test('UC-03.4/AC7 tên màu tiếng Việt, sắc độ và màu nền ổn định theo mã nguồn', () => {
  const gray = { code: 'ghi', name: 'Ghi 1', hex: '#CCCCCC' };
  const dark = { code: 'ghi-dam', name: 'Ghi Đậm', hex: '#CCCCCC' };
  const light = { code: 'ghi-nhat', name: 'Ghi nhạt', hex: '#CCCCCC' };
  const grayAgain = { code: 'grey', name: 'Grey', hex: '#CCCCCC' };
  const labels = [
    ['Đỏ 069', 'Đỏ'],
    ['XANH TRỜI 026', 'Xanh trời'],
    ['White 004', 'Trắng'],
    ['DEN 016', 'Đen'],
    ['BEE 004', 'Be'],
    ['BLUE STRIPES 095', 'Kẻ sọc xanh'],
    ['Hoạ Tiết Hồng 066', 'Họa tiết hồng'],
    ['Navy 024', 'Xanh hải quân'],
  ] as const;
  const labelGroups = labels.map(([name], index) => [{ code: 'label-' + index, name, hex: null }]);
  const patterned = { code: 'kem', name: 'KEM KẺ TÍM', hex: '#800080' };
  const groups = [[gray, dark, light, grayAgain], [dark], [patterned], ...labelGroups];
  const palette = curateColorPalette(groups);
  assert.deepEqual(
    palette,
    curateColorPalette(groups.toReversed().map((group) => group.toReversed())),
  );
  for (const [index, [, name]] of labels.entries()) {
    assert.equal(palette.get('label-' + index)?.name, name);
  }
  assert.equal(palette.get(patterned.code)?.hex, '#FFF3DB');
  assert.equal(palette.get(grayAgain.code)?.name, 'Ghi');
  assert.equal(palette.get(gray.code)?.name, 'Ghi 2');
  assert.equal(palette.get(dark.code)?.name, 'Ghi đậm');
  assert.equal(palette.get(light.code)?.name, 'Ghi nhạt');
  assert.ok(palette.get(dark.code)!.hex < palette.get(grayAgain.code)!.hex);
  assert.ok(palette.get(light.code)!.hex > palette.get(grayAgain.code)!.hex);
  assert.equal(
    new Set(groups[0]!.map(({ code }) => palette.get(code)!.hex)).size,
    groups[0]!.length,
  );
});

// Du lieu YODY khong vao Git (repo cong khai); may co tep thi kiem, CI bo qua.
const published = new URL('../curation/catalog.jsonl', import.meta.url);

test(
  'UC-03.1/AC6 bộ catalog đã xuất có đủ nhóm, SKU, ma trận và hotlink theo màu',
  { skip: !existsSync(published) && 'chưa có tools/crawler/curation/catalog.jsonl' },
  () => {
    const rows = readFileSync(published, 'utf8')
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
    const sharedColors = new Map<string, { name: string; hex: string }>();
    const neighborsByCode = new Map<string, Set<string>>();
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
      const names = new Set<string>();
      const hexes = new Set<string>();
      for (const color of colors) {
        assert.match(
          color.name,
          /^\p{Lu}[\p{Ll}\p{M}]*(?: [\p{Ll}\p{M}]+)*(?: [2-9]| [1-9]\d+)?$/u,
        );
        assert.doesNotMatch(
          color.name,
          /\b(?:black|blue|gray|grey|melanger|mint|navy|pink|red|stripes|white|yellow)\b/iu,
        );
        assert.match(color.hex, /^#[\dA-F]{6}$/u);
        assert.ok(!names.has(color.name), row.sourceKey + ' trùng tên ' + color.name);
        assert.ok(!hexes.has(color.hex), row.sourceKey + ' trùng hex ' + color.hex);
        names.add(color.name);
        hexes.add(color.hex);
        const appearance = { name: color.name, hex: color.hex };
        if (sharedColors.has(color.code))
          assert.deepEqual(sharedColors.get(color.code), appearance);
        sharedColors.set(color.code, appearance);
        const neighbors = neighborsByCode.get(color.code) ?? new Set<string>();
        for (const other of colors) if (other.code !== color.code) neighbors.add(other.name);
        neighborsByCode.set(color.code, neighbors);
        assert.ok(
          row.attributes.originalValues.colors.some(
            (original: { code: string; name: string }) =>
              original.code === color.code && original.name.trim(),
          ),
        );
        assert.ok(
          row.images.filter((image: { colorCode: string }) => image.colorCode === color.code)
            .length >= rules.minImagesPerColor,
        );
      }
      for (const { url } of row.images) assert.equal(new URL(url).hostname, 'buggy.yodycdn.com');
      for (const variant of row.variants) {
        const { code, ...appearance } = variant.color;
        assert.deepEqual(appearance, sharedColors.get(code));
        assert.ok(!skus.has(variant.sku));
        skus.add(variant.sku);
        assert.match(variant.listPrice, /^[1-9]\d*$/u);
        if (variant.salePrice) assert.ok(Number(variant.salePrice) < Number(variant.listPrice));
      }
    }
    for (const [code, { name }] of sharedColors) {
      const suffix = /^(.*) (\d+)$/u.exec(name);
      if (!suffix) continue;
      const neighbors = neighborsByCode.get(code)!;
      const ordinal = Number(suffix[2]);
      assert.ok(ordinal <= neighbors.size + 1, name + ' dùng mã số nguồn');
      for (let index = 1; index < ordinal; index += 1) {
        assert.ok(neighbors.has(index === 1 ? suffix[1]! : suffix[1] + ' ' + index));
      }
    }
    for (const [group, quota] of Object.entries(rules.quotas)) {
      assert.ok((groupCounts.get(group) ?? 0) >= quota.target);
      assert.ok(groupCounts.get(group)! <= quota.max);
    }
  },
);
