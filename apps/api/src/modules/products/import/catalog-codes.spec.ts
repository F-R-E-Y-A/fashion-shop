import { describe, expect, it } from 'vitest';

import { shopAttributes, shopColorCode, shopSku, toShopCodes } from './catalog-codes.js';
import type { ImportProductRow } from './import.types.js';

describe('ma cua shop luc nap (ADR-216)', () => {
  it('YODY- thanh FRY-, yody-x thanh x; chay lai khong doi', () => {
    expect(shopSku('YODY-APM1234-DEN-M')).toBe('FRY-APM1234-DEN-M');
    expect(shopSku(shopSku('YODY-APM1234-DEN-M'))).toBe('FRY-APM1234-DEN-M');
    expect(shopSku('SEED-001-DEN-S')).toBe('SEED-001-DEN-S');
    expect(shopSku('YODY-')).toBe('YODY-');
    expect(shopColorCode('yody-xanh-reu')).toBe('xanh-reu');
    expect(shopColorCode('xanh-reu')).toBe('xanh-reu');
    expect(shopColorCode('yody-')).toBe('yody-');
  });

  it('doi colors[].code va demoPriceSkus; originalValues va source giu nguyen', () => {
    const attributes = {
      colors: [{ code: 'yody-den', name: 'Đen' }, 'hong-kieu', { name: 'không mã' }],
      demoPriceSkus: ['YODY-A-DEN-M', 7],
      originalValues: { colors: ['yody-den'], skus: ['YODY-A-DEN-M'] },
      source: { provider: 'YODY', productId: '1' },
    };
    expect(shopAttributes(attributes)).toEqual({
      ...attributes,
      colors: [{ code: 'den', name: 'Đen' }, 'hong-kieu', { name: 'không mã' }],
      demoPriceSkus: ['FRY-A-DEN-M', 7],
    });
    expect(attributes.colors[0]).toEqual({ code: 'yody-den', name: 'Đen' });
  });

  it('dong nap: SKU, mau bien the, mau anh doi; dong khong co ma nguon giu y het', () => {
    const row: ImportProductRow = {
      sourceKey: 'YODY:1',
      name: 'Áo',
      categorySlug: 'ao-thun',
      images: [
        { url: 'https://a.test/1.jpg', colorCode: 'yody-den' },
        { url: 'https://a.test/2.jpg' },
      ],
      variants: [
        {
          sku: 'YODY-A-DEN-M',
          color: { code: 'yody-den', name: 'Đen' },
          sizeCode: 'M',
          listPrice: '1',
        },
      ],
    };
    const mapped = toShopCodes(row);
    expect(mapped.variants[0]).toMatchObject({ sku: 'FRY-A-DEN-M', color: { code: 'den' } });
    expect(mapped.images.map((image) => image.colorCode)).toEqual(['den', undefined]);
    expect(row.variants[0]!.sku).toBe('YODY-A-DEN-M');
    expect(toShopCodes(mapped)).toEqual(mapped);
  });
});
