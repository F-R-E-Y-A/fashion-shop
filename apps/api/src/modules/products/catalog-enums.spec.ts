import { describe, expect, it } from 'vitest';

import { AttributeSource, ImageKind, ProductFit } from '../../generated/prisma/enums.js';
import {
  ATTRIBUTE_SOURCE_VALUES,
  IMAGE_KIND_VALUES,
  PRODUCT_FIT_VALUES,
} from './dto/catalog-enums.js';
import { PRODUCT_FITS } from './enrichment.js';

describe('enum lam giau catalog khai lai o DTO (ADR-216)', () => {
  it('trung voi enum Prisma', () => {
    expect([...PRODUCT_FIT_VALUES]).toEqual(Object.values(ProductFit));
    expect([...PRODUCT_FITS]).toEqual(Object.values(ProductFit));
    expect([...IMAGE_KIND_VALUES]).toEqual(Object.values(ImageKind));
    expect([...ATTRIBUTE_SOURCE_VALUES]).toEqual(Object.values(AttributeSource));
  });
});
