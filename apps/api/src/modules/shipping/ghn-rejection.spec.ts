import { describe, expect, it } from 'vitest';

import { GhnApiRejectedError } from './ghn.carrier.js';
import { classifyGhnFailure } from './ghn-rejection.js';

const fail = (codeMessage: string | undefined, rawMessage?: string, httpStatus = 400) =>
  classifyGhnFailure({ httpStatus, ghnCode: httpStatus, codeMessage, rawMessage });

describe('ADR-239 phân loại lỗi GHN theo ô người nhận', () => {
  it('PHONE_INVALID chỉ ô số điện thoại, câu khách và câu admin không lộ mã hay chữ Sandbox', () => {
    const rejection = fail('PHONE_INVALID', 'Số điện thoại không hợp lệ');
    expect(rejection).toMatchObject({ field: 'phone', errorCode: 'ADDRESS_PHONE_REJECTED' });
    for (const text of [rejection?.customerMessage, rejection?.adminMessage]) {
      expect(text).not.toMatch(/Sandbox|npm|PHONE_INVALID/u);
    }
    expect(rejection?.detail).toBe('PHONE_INVALID: Số điện thoại không hợp lệ');
  });

  it('không có tuyến hay không có cấu hình phí chỉ ô xã, kể cả khi GHN chỉ gửi câu tiếng Anh', () => {
    expect(fail('ROUTE_NOT_FOUND_SERVICE')?.field).toBe('area');
    expect(fail('SERVICE_NOT_FOUND_CONFIG_FEE')?.field).toBe('area');
    // Tài liệu Preview có ví dụ "route not found service" không kèm code_message.
    expect(fail(undefined, 'route not found service')?.field).toBe('area');
    expect(fail('USER_ERR_COMMON', 'to_ward_name is invalid')?.field).toBe('area');
  });

  it('USER_ERR_COMMON chỉ chặn khi câu GHN nói rõ ô; câu chung chung thì không đủ căn cứ', () => {
    expect(fail('USER_ERR_COMMON', 'to_phone is invalid')?.field).toBe('phone');
    expect(fail('USER_ERR_COMMON', 'to_address is required')?.field).toBe('detail');
    expect(fail('USER_ERR_COMMON', 'Địa chỉ người nhận không hợp lệ')?.field).toBe('detail');
    expect(fail('USER_ERR_COMMON', 'weight must be greater than 0')).toBeNull();
  });

  it('lỗi cấu hình shop và lỗi máy chủ GHN không chặn khách', () => {
    expect(fail('CLIENT_NOT_OWNER_OF_SHOP', 'Client không thuộc shop')).toBeNull();
    // Số hay địa chỉ người gửi sai là cấu hình shop: chặn khách thì chặn mọi đơn.
    expect(fail('PHONE_INVALID', 'from_phone is invalid')).toBeNull();
    expect(fail('USER_ERR_COMMON', 'from_ward_name is invalid')).toBeNull();
    expect(fail('USER_ERR_COMMON', 'Số điện thoại người gửi không hợp lệ')).toBeNull();
    expect(fail('SERVER_ERROR_COMMON', 'phone service down', 500)).toBeNull();
    expect(fail(undefined, undefined, 502)).toBeNull();
  });

  it('GhnApiRejectedError đã phân loại: câu chính cho admin, nguyên văn GHN ở detail', () => {
    const err = new GhnApiRejectedError(
      'GHN từ chối hoặc gặp lỗi: Số điện thoại không hợp lệ',
      400,
      400,
      'PHONE_INVALID',
      'Số điện thoại không hợp lệ',
    );
    expect(err.getStatus()).toBe(503);
    expect(err.message).toBe(err.rejection?.adminMessage);
    expect(err.getResponse()).toMatchObject({
      error: 'Service Unavailable',
      detail: 'PHONE_INVALID: Số điện thoại không hợp lệ',
    });
  });

  it('GhnApiRejectedError chưa phân loại giữ câu có lý do để log và dự phòng đọc được', () => {
    const err = new GhnApiRejectedError(
      'GHN từ chối hoặc gặp lỗi: Client không thuộc shop',
      400,
      400,
      'CLIENT_NOT_OWNER_OF_SHOP',
      'Client không thuộc shop',
    );
    expect(err.message).toBe('GHN từ chối hoặc gặp lỗi: Client không thuộc shop');
    expect(err.rejection).toBeNull();
    expect(err.getResponse()).not.toHaveProperty('detail');
  });
});
