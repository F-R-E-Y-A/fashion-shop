import { ServiceUnavailableException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ShippingDestinationService } from './destination.service.js';
import { GhnApiRejectedError, type GhnCarrierGateway } from './ghn.carrier.js';

const input = {
  administrativeAreaId: 'area-hcm',
  recipientName: 'Khách thử',
  phone: '0901234567',
  detailAddress: '72 Lê Thánh Tôn',
};

function setup(source: string | null = 'dev-online-gateway.ghn.vn') {
  const ghn = {
    coverageSource: vi.fn().mockResolvedValue(source),
    previewOrder: vi.fn().mockResolvedValue({ fee: 30000, expectedDeliveryAt: null }),
  };
  return {
    ghn,
    service: new ShippingDestinationService(ghn as unknown as GhnCarrierGateway),
  };
}

describe('ADR-239 ShippingDestinationService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-21T01:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('GHN tắt hoặc chưa đồng bộ xã: không kiểm, không gọi Preview', async () => {
    const { ghn, service } = setup(null);
    await expect(service.check(input)).resolves.toMatchObject({ status: 'UNVERIFIED' });
    expect(ghn.previewOrder).not.toHaveBeenCalled();
  });

  it('GHN nhận: nhớ theo người nhận, đổi số điện thoại thì hỏi lại; hai lượt cùng lúc chỉ gọi một lần', async () => {
    const { ghn, service } = setup();
    const [first, second] = await Promise.all([service.check(input), service.check(input)]);
    expect(first).toEqual({ status: 'ACCEPTED' });
    expect(second).toEqual({ status: 'ACCEPTED' });
    await service.check(input);
    expect(ghn.previewOrder).toHaveBeenCalledTimes(1);
    expect(ghn.previewOrder).toHaveBeenCalledWith({
      ...input,
      weightGrams: 200,
      insuranceValue: 0,
    });

    await service.check({ ...input, phone: '0912345678' });
    expect(ghn.previewOrder).toHaveBeenCalledTimes(2);
  });

  it('xã không có trong bảng ánh xạ GHN: từ chối ở ô xã', async () => {
    const { ghn, service } = setup();
    ghn.previewOrder.mockResolvedValue(null);
    const result = await service.check(input);
    expect(result).toMatchObject({
      status: 'REJECTED',
      rejection: { field: 'area', errorCode: 'ADDRESS_AREA_REJECTED' },
    });
  });

  it('GHN trả PHONE_INVALID: từ chối ở ô số điện thoại', async () => {
    const { ghn, service } = setup();
    ghn.previewOrder.mockRejectedValue(
      new GhnApiRejectedError('x', 400, 400, 'PHONE_INVALID', 'Số điện thoại không hợp lệ'),
    );
    await expect(service.check(input)).resolves.toMatchObject({
      status: 'REJECTED',
      rejection: { field: 'phone', errorCode: 'ADDRESS_PHONE_REJECTED' },
    });
  });

  it('GHN không trả lời: cho qua, chỉ nhớ 30 giây rồi hỏi lại', async () => {
    const { ghn, service } = setup();
    ghn.previewOrder.mockRejectedValue(
      new ServiceUnavailableException('Không thể kết nối GHN: timeout'),
    );
    await expect(service.check(input)).resolves.toMatchObject({ status: 'UNVERIFIED' });
    await service.check(input);
    expect(ghn.previewOrder).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(31_000);
    ghn.previewOrder.mockResolvedValue({ fee: 30000, expectedDeliveryAt: null });
    await expect(service.check(input)).resolves.toEqual({ status: 'ACCEPTED' });
    expect(ghn.previewOrder).toHaveBeenCalledTimes(2);
  });

  it('lỗi đọc phạm vi GHN coi như chưa bật, không làm hỏng việc lưu địa chỉ', async () => {
    const { ghn, service } = setup();
    ghn.coverageSource.mockRejectedValue(new Error('db down'));
    await expect(service.coverageSource()).resolves.toBeNull();
    await expect(service.check(input)).resolves.toMatchObject({ status: 'UNVERIFIED' });
  });
});
