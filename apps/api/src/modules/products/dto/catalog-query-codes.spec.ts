import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';

import { ListProductsQuery } from './list-products.query.js';
import { ProductImageItemDto } from './update-product-images.dto.js';

describe('tham so loc occasions/fits nhan ca ma bang (ADR-216)', () => {
  it('CONG_SO va cong-so cung thanh khoa cong-so; SLIM thanh slim', async () => {
    const query = plainToInstance(ListProductsQuery, {
      occasions: 'CONG_SO,the-thao',
      fits: ['SLIM', 'relaxed'],
    });
    expect(await validate(query)).toEqual([]);
    expect(query.occasions).toEqual(['cong-so', 'the-thao']);
    expect(query.fits).toEqual(['slim', 'relaxed']);
  });

  it('gia tri la van bi tu choi', async () => {
    const query = plainToInstance(ListProductsQuery, { occasions: 'Cong So!' });
    expect((await validate(query)).map((e) => e.property)).toEqual(['occasions']);
  });
});

describe('ProductImageItemDto.kind (ADR-216)', () => {
  const errorsOf = async (kind: unknown) =>
    validate(
      plainToInstance(ProductImageItemDto, {
        id: '6f1c2c8e-8a52-4b55-9d3c-0d3c6f0f8a11',
        alt: null,
        ...(kind === 'omit' ? {} : { kind }),
      }),
    );

  it.each(['MODEL', 'FLAT', 'DETAIL', null, 'omit'])('nhan %s', async (kind) => {
    expect(await errorsOf(kind)).toEqual([]);
  });

  it.each(['model', 'BACK', 3])('tu choi %s', async (kind) => {
    expect((await errorsOf(kind)).map((e) => e.property)).toEqual(['kind']);
  });
});
