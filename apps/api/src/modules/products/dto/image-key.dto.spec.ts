import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';

import { CreateInitialImageDto } from './create-product.dto.js';
import { ProductImageItemDto } from './update-product-images.dto.js';

const ADMIN = '11111111-1111-4111-8111-111111111111';
const IMAGE_ID = '22222222-2222-4222-8222-222222222222';

const keyErrors = async (dto: new () => object, key: string) => {
  const errors = await validate(plainToInstance(dto, { id: IMAGE_ID, key, alt: null }), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return errors.filter((error) => error.property === 'key');
};

describe('Khóa ảnh sản phẩm ở DTO quản trị (UC-04.2/AC57, BUG-020)', () => {
  it.each([
    ['CreateInitialImageDto', CreateInitialImageDto],
    ['ProductImageItemDto', ProductImageItemDto],
  ] as const)('UC-04.2/AC57 BUG-020 %s nhận khóa máy chủ cấp', async (_name, dto) => {
    expect(await keyErrors(dto, `freya/products/${ADMIN}/0a1b2c3d4e5f60718293a4b5`)).toEqual([]);
  });

  it.each([
    ['..', `freya/products/${ADMIN}/../../reviews/${ADMIN}/img1`],
    ['.', `freya/products/${ADMIN}/./img1`],
    ['rỗng giữa', `freya/products/${ADMIN}//img1`],
    ['rỗng cuối', `freya/products/${ADMIN}/img1/`],
    ['rỗng đầu', `/freya/products/${ADMIN}/img1`],
  ])(
    'UC-04.2/AC57 BUG-020 khóa có đoạn %s bị chặn ở cả DTO tạo và DTO sửa bộ ảnh',
    async (_case, key) => {
      expect(await keyErrors(CreateInitialImageDto, key)).toHaveLength(1);
      expect(await keyErrors(ProductImageItemDto, key)).toHaveLength(1);
    },
  );
});
