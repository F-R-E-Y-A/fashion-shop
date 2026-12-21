import type { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Env } from '../../infra/config/env.js';
import type { PrismaService } from '../../infra/prisma/prisma.service.js';
import { GhnApiRejectedError, GhnCarrierGateway } from './ghn.carrier.js';

function makeConfig(values: Partial<Record<keyof Env, unknown>> = {}): ConfigService<Env, true> {
  return { get: vi.fn((key: keyof Env) => values[key]) } as unknown as ConfigService<Env, true>;
}

const sandbox = makeConfig({
  NODE_ENV: 'test',
  GHN_API_URL: 'https://dev-online-gateway.ghn.vn/shiip/public-api',
  GHN_TOKEN: 'sandbox-tok',
  GHN_SHOP_ID: '190001',
  GHN_SERVICE_TYPE_ID: 2,
  GHN_QUOTE_TIMEOUT_MS: 2000,
});

const probe = {
  administrativeAreaId: 'area-hcm',
  recipientName: 'Khách thử',
  phone: '0901234567',
  detailAddress: '72 Lê Thánh Tôn',
  weightGrams: 400,
  insuranceValue: 350000,
};

const mapped = () =>
  ({
    ghnAreaMapping: {
      findUnique: vi
        .fn()
        .mockResolvedValue({ provinceName: 'Hồ Chí Minh', wardName: 'Phường Bến Nghé' }),
    },
  }) as unknown as PrismaService;

describe('ADR-239 GHN Preview kiểm người nhận', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('gửi người nhận thật và tên xã đã ánh xạ tới /preview, không thu hộ, trả phí và ngày giao', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          code: 200,
          data: {
            order_code: '',
            total_fee: 36300,
            expected_delivery_time: '2026-12-24T16:59:59Z',
          },
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await new GhnCarrierGateway(sandbox, mapped()).previewOrder(probe);

    expect(result).toEqual({ fee: 36300, expectedDeliveryAt: '2026-12-24T16:59:59Z' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      'https://dev-online-gateway.ghn.vn/shiip/public-api/v2/shipping-order/preview',
    );
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body).toMatchObject({
      to_name: 'Khách thử',
      to_phone: '0901234567',
      to_address: '72 Lê Thánh Tôn',
      to_province_name: 'Hồ Chí Minh',
      to_ward_name: 'Phường Bến Nghé',
      is_new_to_address: true,
      cod_amount: 0,
      weight: 400,
      insurance_value: 350000,
      service_type_id: 2,
      payment_type_id: 1,
    });
    // Không gửi mã đơn: Preview không được trùng hay giữ chỗ mã đơn thật.
    expect(body).not.toHaveProperty('client_order_code');
  });

  it('xã chưa có ánh xạ trả null, không gọi GHN', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const prisma = {
      ghnAreaMapping: { findUnique: vi.fn().mockResolvedValue(null) },
    } as unknown as PrismaService;

    await expect(new GhnCarrierGateway(sandbox, prisma).previewOrder(probe)).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('GHN trả PHONE_INVALID thì ném lỗi mang ô cần sửa', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            code: 400,
            code_message: 'PHONE_INVALID',
            message: 'Số điện thoại không hợp lệ',
          }),
          { status: 400 },
        ),
      ),
    );

    const err = await new GhnCarrierGateway(sandbox, mapped())
      .previewOrder(probe)
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(GhnApiRejectedError);
    expect((err as GhnApiRejectedError).rejection?.field).toBe('phone');
  });

  it('coverageSource chỉ trả host khi GHN cấu hình và đã đồng bộ ít nhất một xã', async () => {
    const findFirst = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({ areaId: 'a' });
    const prisma = { ghnAreaMapping: { findFirst } } as unknown as PrismaService;

    await expect(new GhnCarrierGateway(makeConfig(), prisma).coverageSource()).resolves.toBeNull();
    expect(findFirst).not.toHaveBeenCalled();

    const gateway = new GhnCarrierGateway(sandbox, prisma);
    await expect(gateway.coverageSource()).resolves.toBeNull();
    await expect(gateway.coverageSource()).resolves.toBe('dev-online-gateway.ghn.vn');
    expect(findFirst).toHaveBeenLastCalledWith({
      where: { source: 'dev-online-gateway.ghn.vn' },
      select: { areaId: true },
    });
  });
});
