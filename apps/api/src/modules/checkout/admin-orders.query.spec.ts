import { readFileSync } from 'node:fs';

import { ValidationPipe } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { describe, expect, it } from 'vitest';

import { OrderStatus } from '../../generated/prisma/client.js';
import {
  ADMIN_ORDER_STATUSES,
  ExportAdminOrdersQuery,
  ListAdminOrdersQuery,
  UpdateOrderInternalNoteDto,
} from './dto/admin-orders.dto.js';
import { ListMyOrdersQuery, MY_ORDER_TAB_STATUSES, MY_ORDER_TABS } from './dto/checkout.dto.js';

describe('ListAdminOrdersQuery', () => {
  it('danh sach trang thai khai lai khop enum OrderStatus cua Prisma', () => {
    expect([...ADMIN_ORDER_STATUSES].sort()).toEqual(Object.values(OrderStatus).sort());
  });

  it('UC-12.1/AC7 status nhieu gia tri cach dau phay, attention chi nhan true/false', () => {
    const ok = plainToInstance(ListAdminOrdersQuery, {
      status: 'PROCESSING, SHIPPED',
      attention: 'true',
    });
    expect(validateSync(ok)).toHaveLength(0);
    expect(ok).toMatchObject({ status: ['PROCESSING', 'SHIPPED'], attention: true, page: 1 });
    const bad = plainToInstance(ListAdminOrdersQuery, {
      status: 'PROCESSING,NOPE',
      attention: '1',
    });
    expect(
      validateSync(bad)
        .map((error) => error.property)
        .sort(),
    ).toEqual(['attention', 'status']);
  });

  it('CODEX_REVIEW92 overview orders request must satisfy real API whitelist without frontend tab', async () => {
    const source = readFileSync('../web/src/features/overview/admin-overview.api.ts', 'utf8');
    const endpoint = source.match(/orders: '([^']+)'/)![1]!;
    const query = Object.fromEntries(new URL(endpoint, 'http://test.local').searchParams);
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
    });
    // Query hop le khong chua tab phai duoc chap nhan
    await expect(
      pipe.transform(query, { type: 'query', metatype: ListAdminOrdersQuery }),
    ).resolves.toBeDefined();

    // Query chua tab la state rieng cua web, phai bi chan boi forbidNonWhitelisted
    await expect(
      pipe.transform({ ...query, tab: 'all' }, { type: 'query', metatype: ListAdminOrdersQuery }),
    ).rejects.toSatisfy((err: unknown) => {
      const res = (err as { getResponse?: () => { message?: string[] } }).getResponse?.();
      return Array.isArray(res?.message) && res.message.includes('property tab should not exist');
    });
  });

  it('PH-03 (#197) kiểm tra bộ lọc ngày from/to hợp lệ, chặn ngày sai lịch và from > to', () => {
    const ok = plainToInstance(ListAdminOrdersQuery, {
      from: '2026-12-01',
      to: '2026-12-04',
      status: 'DELIVERED',
    });
    expect(validateSync(ok)).toHaveLength(0);
    expect(ok).toMatchObject({ from: '2026-12-01', to: '2026-12-04', status: ['DELIVERED'] });

    const invalidDate = plainToInstance(ExportAdminOrdersQuery, {
      from: '2026-02-30',
      to: '2026-03-01',
    });
    expect(validateSync(invalidDate).length).toBeGreaterThan(0);

    const reversed = plainToInstance(ExportAdminOrdersQuery, {
      from: '2026-12-10',
      to: '2026-12-04',
    });
    expect(validateSync(reversed).length).toBeGreaterThan(0);

    const tooWide = plainToInstance(ExportAdminOrdersQuery, {
      from: '2025-01-01',
      to: '2026-12-04',
    });
    expect(validateSync(tooWide).length).toBeGreaterThan(0);
  });

  it('PH-03 (#197) UpdateOrderInternalNoteDto trim chuỗi, chuẩn hóa rỗng về null và chặn sai kiểu', () => {
    const trimmed = plainToInstance(UpdateOrderInternalNoteDto, {
      internalNote: '  Gọi khách trước 15 phút  ',
    });
    expect(validateSync(trimmed)).toHaveLength(0);
    expect(trimmed.internalNote).toBe('Gọi khách trước 15 phút');

    const cleared = plainToInstance(UpdateOrderInternalNoteDto, { internalNote: '   ' });
    expect(validateSync(cleared)).toHaveLength(0);
    expect(cleared.internalNote).toBeNull();

    const explicitNull = plainToInstance(UpdateOrderInternalNoteDto, { internalNote: null });
    expect(validateSync(explicitNull)).toHaveLength(0);
    expect(explicitNull.internalNote).toBeNull();

    const missing = plainToInstance(UpdateOrderInternalNoteDto, {});
    expect(validateSync(missing).length).toBeGreaterThan(0);

    const wrongType = plainToInstance(UpdateOrderInternalNoteDto, { internalNote: 123 });
    expect(validateSync(wrongType).length).toBeGreaterThan(0);

    const tooLong = plainToInstance(UpdateOrderInternalNoteDto, {
      internalNote: 'a'.repeat(2001),
    });
    expect(validateSync(tooLong).length).toBeGreaterThan(0);
  });

  it('PH-02 (#246) ListMyOrdersQuery và MY_ORDER_TAB_STATUSES bao phủ đủ mọi OrderStatus không trùng lặp', () => {
    const mapped = Object.values(MY_ORDER_TAB_STATUSES).flat();
    expect(new Set(mapped).size).toBe(mapped.length);
    expect([...mapped].sort()).toEqual(Object.values(OrderStatus).sort());

    for (const tab of MY_ORDER_TABS) {
      const ok = plainToInstance(ListMyOrdersQuery, { tab, page: '1', pageSize: '10' });
      expect(validateSync(ok)).toHaveLength(0);
    }
    const invalid = plainToInstance(ListMyOrdersQuery, { tab: 'unknown' });
    expect(validateSync(invalid).map((e) => e.property)).toEqual(['tab']);
  });
});
