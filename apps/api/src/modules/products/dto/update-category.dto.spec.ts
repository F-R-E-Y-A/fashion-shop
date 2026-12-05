import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';

import { UpdateCategoryDto } from './update-category.dto.js';

const messagesOf = async (searchAliases: unknown): Promise<string[]> => {
  const dto = plainToInstance(UpdateCategoryDto, {
    searchAliases,
    expectedUpdatedAt: '2026-11-10T08:00:00.000Z',
  });
  const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
  return errors.flatMap((error) => Object.values(error.constraints ?? {}));
};

describe('UpdateCategoryDto.searchAliases (UC-03.2/AC11)', () => {
  it('UC-03.2/AC11 alias hop le, ke ca co dau va co gach ngang, thi qua', async () => {
    expect(await messagesOf(['sơ mi', 't-shirt', 'áo gió 2'])).toEqual([]);
    expect(await messagesOf([])).toEqual([]);
    expect(await messagesOf(undefined)).toEqual([]);
  });

  it.each([
    ['khong phai mang', 'sơ mi', 'searchAliases phải là mảng tên gọi khác'],
    [
      'qua 32 muc',
      Array.from({ length: 33 }, (_, index) => `alias ${index}`),
      'searchAliases nhận tối đa 32 tên gọi khác',
    ],
    ['trung nhau khi bo hoa thuong', ['Sơ mi', 'sơ mi '], 'searchAliases không được trùng nhau'],
    [
      'ky tu la',
      ['áo_gió'],
      'Mỗi tên gọi khác chỉ gồm chữ và số, các từ cách nhau một dấu cách hoặc một gạch ngang',
    ],
    ['dai qua 80 ky tu', ['a'.repeat(81)], 'Mỗi tên gọi khác dài tối đa 80 ký tự'],
  ])('UC-03.2/AC11 alias %s thi bao loi tieng Viet', async (_case, value, message) => {
    expect(await messagesOf(value)).toContain(message);
  });
});
