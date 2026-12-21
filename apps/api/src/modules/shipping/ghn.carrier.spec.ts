import { ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Env } from '../../infra/config/env.js';
import type { PrismaService } from '../../infra/prisma/prisma.service.js';
import { GhnCarrierGateway } from './ghn.carrier.js';
import { mapGhnStatus } from './ghn-status.map.js';

function makeConfig(values: Partial<Record<keyof Env, unknown>> = {}): ConfigService<Env, true> {
  return {
    get: vi.fn((key: keyof Env) => values[key]),
  } as unknown as ConfigService<Env, true>;
}

describe('GhnCarrierGateway', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('configured() kiểm tra đủ GHN_TOKEN và GHN_SHOP_ID là số nguyên dương', () => {
    expect(new GhnCarrierGateway(makeConfig()).configured()).toBe(false);
    expect(
      new GhnCarrierGateway(makeConfig({ GHN_TOKEN: 'tok', GHN_SHOP_ID: 'abc' })).configured(),
    ).toBe(false);
    expect(
      new GhnCarrierGateway(
        makeConfig({ GHN_TOKEN: 'tok-123', GHN_SHOP_ID: '190001' }),
      ).configured(),
    ).toBe(true);
  });

  it('UC-12.2/AC4 tạo vận đơn từ tên chuẩn của mã xã đã ánh xạ, một lần gọi GHN', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: 200,
          data: {
            order_code: 'L4GHN888',
            expected_delivery_time: '2026-11-20T09:00:00Z',
          },
        }),
        { status: 200 },
      ),
    );

    vi.stubGlobal('fetch', fetchMock);

    const findMapping = vi
      .fn()
      .mockResolvedValue({ provinceName: 'Hồ Chí Minh', wardName: 'Phường Bến Nghé' });
    const gateway = new GhnCarrierGateway(
      makeConfig({
        NODE_ENV: 'test',
        GHN_API_URL: 'https://dev-online-gateway.ghn.vn/shiip/public-api',
        GHN_TOKEN: 'sandbox-tok',
        GHN_SHOP_ID: '190001',
      }),
      { ghnAreaMapping: { findUnique: findMapping } } as unknown as PrismaService,
    );

    const res = await gateway.createOrder({
      orderId: 'o1',
      orderCode: 'FR2611160001',
      carrierName: 'GHN',
      recipientName: 'Nguyễn Văn A',
      phone: '0909123456',
      detailAddress: '72 Lê Thánh Tôn',
      administrativeAreaId: 'area-1',
      commune: 'Ben Nghe',
      province: 'TP.HCM',
      codAmount: 350000,
      insuranceValue: 350000,
      items: [{ name: 'Áo sơ mi', code: 'v1', quantity: 1, weightGrams: 300, price: 350000 }],
    });

    expect(res.trackingNumber).toBe('L4GHN888');
    expect(res.isMock).toBe(false);
    expect(res.carrierStatus).toBe('ready_to_pick');
    // Tra bang theo ma xa va host GHN; khong goi master-data de khop ten luc tao don.
    expect(findMapping).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { areaId_source: { areaId: 'area-1', source: 'dev-online-gateway.ghn.vn' } },
      }),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const createCall = fetchMock.mock.calls[0]!;
    expect(String(createCall[0])).toMatch(/\/v2\/shipping-order\/create$/u);
    const payload = JSON.parse(String(createCall[1]?.body)) as Record<string, unknown>;
    expect(payload.is_new_to_address).toBe(true);
    expect(payload.to_province_name).toBe('Hồ Chí Minh');
    expect(payload.to_ward_name).toBe('Phường Bến Nghé');
    expect(payload.cod_amount).toBe(350000);
  });

  it('queryOrderByClientCode khôi phục trạng thái + updated_date, chỉ trả null khi ORDER_NOT_FOUND/404 và ném lỗi khi HTTP 400 khác (CLIENT_NOT_OWNER_OF_SHOP)', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: 200,
            data: {
              order_code: 'L4GHN777',
              client_order_code: 'FR2611190001',
              status: 'delivered',
              leadtime: '2026-11-22T10:00:00Z',
              updated_date: '2026-11-20T01:05:00Z',
            },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: 400,
            code_message: 'ORDER_NOT_FOUND',
            message: 'ORDER_NOT_FOUND - không tìm thấy đơn hàng',
          }),
          { status: 400 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: 400,
            code_message: 'CLIENT_NOT_OWNER_OF_SHOP',
            message: 'Client không thuộc shop này',
          }),
          { status: 400 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: 400,
            code_message: '',
            message: 'ORDER_NOT_FOUND - không tìm thấy đơn',
          }),
          { status: 400 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: 404,
            code_message: 'SHOP_NOT_FOUND',
            message: 'Shop không tồn tại',
          }),
          { status: 404 },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    const gateway = new GhnCarrierGateway(
      makeConfig({
        NODE_ENV: 'test',
        GHN_API_URL: 'https://dev-online-gateway.ghn.vn/shiip/public-api',
        GHN_TOKEN: 'sandbox-tok',
        GHN_SHOP_ID: '190001',
      }),
    );

    const recovered = await gateway.queryOrderByClientCode('FR2611190001');
    expect(recovered).toEqual(
      expect.objectContaining({
        trackingNumber: 'L4GHN777',
        isMock: false,
        status: 'DELIVERED',
        carrierStatus: 'delivered',
        expectedDeliveryAt: '2026-11-22T10:00:00Z',
        occurredAt: '2026-11-20T01:05:00Z',
      }),
    );

    const missing = await gateway.queryOrderByClientCode('FR2611199999');
    expect(missing).toBeNull();

    // R2-P1.2: HTTP 400 với code_message=CLIENT_NOT_OWNER_OF_SHOP KHÔNG được coi là "không tìm thấy"
    await expect(gateway.queryOrderByClientCode('FR2611198888')).rejects.toThrow(
      ServiceUnavailableException,
    );

    // code_message rỗng nhưng message chứa ORDER_NOT_FOUND (có dấu gạch dưới) -> nhận là không tìm thấy
    expect(await gateway.queryOrderByClientCode('FR2611197777')).toBeNull();

    // 404 kèm code_message không phải nhóm ORDER_NOT_FOUND (SHOP_NOT_FOUND) -> phải ném lỗi
    await expect(gateway.queryOrderByClientCode('FR2611196666')).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  it('UC-12.2/AC14 queryOrder đọc tiền thu hộ; ngày null hoặc 0001-01-01 là chưa, thiếu cod_amount thì không có khối cod', async () => {
    const detail = (data: Record<string, unknown>) =>
      new Response(
        JSON.stringify({ code: 200, data: { order_code: 'L146', status: 'delivered', ...data } }),
        {
          status: 200,
        },
      );
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          detail({
            cod_amount: 250000,
            is_cod_collected: true,
            cod_collect_date: '2026-11-28T09:00:00Z',
            is_cod_transferred: false,
            cod_transfer_date: '0001-01-01T00:00:00Z',
            cod_failed_amount: 0,
          }),
        )
        .mockResolvedValueOnce(detail({ cod_amount: '0', cod_collect_date: null }))
        .mockResolvedValueOnce(detail({})),
    );
    const gateway = new GhnCarrierGateway(
      makeConfig({
        NODE_ENV: 'test',
        GHN_API_URL: 'https://dev-online-gateway.ghn.vn/shiip/public-api',
        GHN_TOKEN: 'sandbox-tok',
        GHN_SHOP_ID: '190001',
      }),
    );

    expect((await gateway.queryOrder('L146'))?.cod).toEqual({
      amount: 250000,
      collected: true,
      collectedAt: '2026-11-28T09:00:00Z',
      transferred: false,
      transferredAt: null,
      failedAmount: 0,
    });
    expect((await gateway.queryOrder('L146'))?.cod).toEqual({
      amount: 0,
      collected: false,
      collectedAt: null,
      transferred: false,
      transferredAt: null,
      failedAmount: 0,
    });
    expect((await gateway.queryOrder('L146'))?.cod).toBeUndefined();
  });

  it('R3-P2.2: queryOrderByClientCode báo 503 khi HTTP 200 trả thân không phải JSON, thiếu data, thiếu order_code hoặc trang HTML 404 (không trả null)', async () => {
    const fetchMock = vi
      .fn()
      // 1. HTTP 200 thân HTML (không phải JSON)
      .mockResolvedValueOnce(new Response('<html>Gateway Page</html>', { status: 200 }))
      // 2. HTTP 200 JSON rỗng thiếu data
      .mockResolvedValueOnce(new Response(JSON.stringify({ code: 200 }), { status: 200 }))
      // 3. HTTP 200 có data nhưng thiếu order_code
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: 200, data: { status: 'ready_to_pick' } }), {
          status: 200,
        }),
      )
      // 4. HTTP 404 trang HTML từ proxy/gateway (không phải JSON envelope của GHN)
      .mockResolvedValueOnce(new Response('<html>404 Not Found</html>', { status: 404 }))
      // 5. HTTP 404 JSON envelope hợp lệ từ GHN -> trả null
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: 404, message: 'Order not found' }), { status: 404 }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const gateway = new GhnCarrierGateway(
      makeConfig({
        NODE_ENV: 'test',
        GHN_API_URL: 'https://dev-online-gateway.ghn.vn/shiip/public-api',
        GHN_TOKEN: 'sandbox-tok',
        GHN_SHOP_ID: '190001',
      }),
    );

    await expect(gateway.queryOrderByClientCode('FR-HTML-200')).rejects.toThrow(
      ServiceUnavailableException,
    );
    await expect(gateway.queryOrderByClientCode('FR-NO-DATA')).rejects.toThrow(
      ServiceUnavailableException,
    );
    await expect(gateway.queryOrderByClientCode('FR-NO-CODE')).rejects.toThrow(
      ServiceUnavailableException,
    );
    await expect(gateway.queryOrderByClientCode('FR-HTML-404')).rejects.toThrow(
      ServiceUnavailableException,
    );
    expect(await gateway.queryOrderByClientCode('FR-JSON-404')).toBeNull();
  });

  it('mapGhnStatus giữ picking ở PENDING, chỉ chuyển IN_TRANSIT từ picked, và đưa scrap/cancel vào FAILED thay vì RETURNED', () => {
    expect(mapGhnStatus('picking')?.status).toBe('PENDING');
    expect(mapGhnStatus('money_collect_picking')?.status).toBe('PENDING');
    expect(mapGhnStatus('picked')?.status).toBe('IN_TRANSIT');
    expect(mapGhnStatus('scrap')?.status).toBe('FAILED');
    expect(mapGhnStatus('cancel')?.status).toBe('FAILED');
    expect(mapGhnStatus('returned')?.status).toBe('RETURNED');
  });

  it('createOrder chặn URL giả mạo ngoài whitelist GHN (trừ localhost khi test)', async () => {
    const gateway = new GhnCarrierGateway(
      makeConfig({
        NODE_ENV: 'production',
        GHN_API_URL: 'http://169.254.169.254/latest',
        GHN_TOKEN: 'tok',
        GHN_SHOP_ID: '190001',
      }),
    );

    await expect(
      gateway.createOrder({
        orderId: 'o1',
        orderCode: 'FR1',
        carrierName: 'GHN',
        recipientName: 'A',
        phone: '090',
        detailAddress: '1',
        commune: 'P',
        province: 'HCM',
        codAmount: 0,
        insuranceValue: 0,
        items: [],
      }),
    ).rejects.toThrow(ServiceUnavailableException);
  });

  it('parseWebhook kiểm tra ShopID khớp cấu hình và ánh xạ đúng trạng thái GHN', () => {
    const gateway = new GhnCarrierGateway(makeConfig({ GHN_SHOP_ID: '190001' }));

    expect(
      gateway.parseWebhook({ ShopID: 999999, OrderCode: 'L4GHN', Status: 'delivering' }),
    ).toBeNull();
    expect(gateway.parseWebhook(null as unknown as Record<string, unknown>)).toBeNull();
    expect(gateway.parseWebhook([] as unknown as Record<string, unknown>)).toBeNull();

    const parsed = gateway.parseWebhook({
      ShopID: 190001,
      OrderCode: 'L4GHN888',
      ClientOrderCode: 'FR2611160001',
      Status: 'delivery_fail',
      Reason: 'Khách hẹn lại ngày giao',
    });

    expect(parsed).toEqual({
      trackingNumber: 'L4GHN888',
      clientOrderCode: 'FR2611160001',
      status: 'FAILED',
      carrierStatus: 'delivery_fail',
      note: 'Khách hẹn lại ngày giao',
      occurredAt: undefined,
    });
  });

  describe('ánh xạ địa giới GHN', () => {
    const sandbox = makeConfig({
      NODE_ENV: 'test',
      GHN_API_URL: 'https://dev-online-gateway.ghn.vn/shiip/public-api',
      GHN_TOKEN: 'sandbox-tok',
      GHN_SHOP_ID: '190001',
    });
    const input = {
      orderId: 'o1',
      orderCode: 'FR2611160001',
      carrierName: 'GHN',
      recipientName: 'Nguyễn Văn A',
      phone: '0909123456',
      detailAddress: '15 Thùy Vân',
      commune: 'Phường Vũng Tàu',
      province: 'Thành phố Hồ Chí Minh',
      codAmount: 0,
      insuranceValue: 0,
      items: [],
    };
    const page = (data: unknown) =>
      new Response(JSON.stringify({ code: 200, message: 'Success', data }), { status: 200 });

    it('UC-12.2/AC5 xã chưa có ánh xạ: 422 kèm mã xã và cách sửa, lệnh đồng bộ nằm ở detail, không gọi GHN', async () => {
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);
      const prisma = {
        ghnAreaMapping: { findUnique: vi.fn().mockResolvedValue(null) },
        administrativeArea: { findUnique: vi.fn().mockResolvedValue({ code: '26506' }) },
      } as unknown as PrismaService;
      const gateway = new GhnCarrierGateway(sandbox, prisma);

      const err = await gateway
        .createOrder({ ...input, administrativeAreaId: 'area-1' })
        .catch((e: unknown) => e);

      expect(err).toBeInstanceOf(UnprocessableEntityException);
      const message = (err as Error).message;
      expect(message).toContain('Phường Vũng Tàu, Thành phố Hồ Chí Minh (mã 26506)');
      expect(message).toContain('chưa có mã GHN');
      // ADR-239: câu chính cho admin không chứa lệnh; lệnh nằm trong khối chi tiết kỹ thuật.
      expect(message).not.toContain('npm');
      const body = (err as UnprocessableEntityException).getResponse() as { detail?: string };
      expect(body.detail).toContain('npm run ghn:sync-areas');
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('UC-12.2/AC6 địa chỉ cũ không có mã xã: 422 hướng dẫn tạo vận đơn mô phỏng, không tra bảng', async () => {
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);
      const findMapping = vi.fn();
      const gateway = new GhnCarrierGateway(sandbox, {
        ghnAreaMapping: { findUnique: findMapping },
      } as unknown as PrismaService);

      const err = await gateway.createOrder(input).catch((e: unknown) => e);

      expect(err).toBeInstanceOf(UnprocessableEntityException);
      expect((err as Error).message).toContain('được lưu trước khi có mã xã/phường');
      expect((err as Error).message).toContain('tạo vận đơn mô phỏng (Dự phòng)');
      expect(findMapping).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('UC-12.2/AC7 listPlaces lật trang 200, chỉ giữ status 1; data null hay _id trùng là lỗi', async () => {
      const wards = Array.from({ length: 201 }, (_, i) => ({
        _id: 1003000 + i,
        name: `Phường ${i}`,
        parent_id: 1000001,
        status: i === 200 ? 10 : 1,
      }));
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(page(wards.slice(0, 200)))
        .mockResolvedValueOnce(page(wards.slice(200)));
      vi.stubGlobal('fetch', fetchMock);
      const gateway = new GhnCarrierGateway(sandbox);

      const places = await gateway.listPlaces(1000001);

      expect(places).toHaveLength(200);
      expect(places.some((p) => p.status !== 1)).toBe(false);
      expect(fetchMock.mock.calls.map((c) => new URL(String(c[0])).search)).toEqual([
        '?limit=200&offset=0&province_id=1000001',
        '?limit=200&offset=200&province_id=1000001',
      ]);

      // GHN tra HTTP 200 kem data null khi sai province_id.
      fetchMock.mockResolvedValueOnce(page(null));
      await expect(gateway.listPlaces(999)).rejects.toThrow(
        'GHN trả về danh mục trống cho tỉnh 999',
      );
      fetchMock.mockResolvedValueOnce(page([wards[0], wards[0]]));
      await expect(gateway.listPlaces(1000001)).rejects.toThrow('Danh mục GHN không hợp lệ');
    });
  });

  describe('quoteFee (PH-02 Issue #194)', () => {
    const sandbox = makeConfig({
      NODE_ENV: 'test',
      GHN_API_URL: 'https://dev-online-gateway.ghn.vn/shiip/public-api',
      GHN_TOKEN: 'sandbox-tok',
      GHN_SHOP_ID: '190001',
      GHN_SERVICE_TYPE_ID: 2,
      GHN_QUOTE_TIMEOUT_MS: 2000,
    });

    it('gọi POST /v2/shipping-order/fee với to_ward_id_v2 và /leadtime trả phí + ngày giao dự kiến', async () => {
      const fetchMock = vi.fn().mockImplementation(async (url: string) => {
        if (url.endsWith('/v2/shipping-order/fee')) {
          return new Response(
            JSON.stringify({ code: 200, data: { total: 34500, service_fee: 34500 } }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({
            code: 200,
            data: {
              leadtime: 1796428799,
              leadtime_order: { to_estimate_date: '2026-12-05T16:59:59Z' },
            },
          }),
          { status: 200 },
        );
      });
      vi.stubGlobal('fetch', fetchMock);

      const prisma = {
        ghnAreaMapping: {
          findUnique: vi.fn().mockResolvedValue({
            provinceName: 'Hồ Chí Minh',
            wardId: 1003001,
            wardName: 'Phường Bến Nghé',
            districtId: null,
            legacyWardCode: null,
          }),
        },
      } as unknown as PrismaService;
      const gateway = new GhnCarrierGateway(sandbox, prisma);

      const quoted = await gateway.quoteFee({
        administrativeAreaId: 'area-hcm',
        weightGrams: 400,
        insuranceValue: 350000,
      });

      expect(quoted).toEqual({
        fee: 34500,
        expectedDeliveryAt: '2026-12-05T16:59:59.000Z',
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      const feeCall = fetchMock.mock.calls.find(([u]) =>
        String(u).endsWith('/v2/shipping-order/fee'),
      );
      expect(feeCall).toBeDefined();
      const feeBody = JSON.parse(String(feeCall?.[1]?.body)) as Record<string, unknown>;
      expect(feeBody).toMatchObject({
        service_type_id: 2,
        weight: 400,
        insurance_value: 350000,
        is_new_to_address: true,
        to_ward_id_v2: 1003001,
        to_address_v2: 'Phường Bến Nghé, Hồ Chí Minh',
      });
    });

    it('vẫn giữ phí GHN hợp lệ khi /leadtime lỗi và quy đổi Unix seconds khi thiếu to_estimate_date', async () => {
      const fetchMock = vi
        .fn()
        .mockImplementationOnce(
          async () =>
            new Response(JSON.stringify({ code: 200, data: { total: 22000 } }), { status: 200 }),
        )
        .mockRejectedValueOnce(new Error('leadtime timeout'))
        .mockImplementationOnce(
          async () =>
            new Response(JSON.stringify({ code: 200, data: { total: 28000 } }), { status: 200 }),
        )
        .mockImplementationOnce(
          async () =>
            new Response(JSON.stringify({ code: 200, data: { leadtime: 1796400000 } }), {
              status: 200,
            }),
        );
      vi.stubGlobal('fetch', fetchMock);

      const prisma = {
        ghnAreaMapping: {
          findUnique: vi.fn().mockResolvedValue({
            provinceName: 'Hà Nội',
            wardId: 2001001,
            wardName: 'Phường Hoàn Kiếm',
            districtId: 1482,
            legacyWardCode: '1A0101',
          }),
        },
      } as unknown as PrismaService;
      const gateway = new GhnCarrierGateway(sandbox, prisma);

      const first = await gateway.quoteFee({
        administrativeAreaId: 'area-hn',
        weightGrams: 200,
        insuranceValue: 200000,
      });
      expect(first).toEqual({ fee: 22000, expectedDeliveryAt: null });

      const second = await gateway.quoteFee({
        administrativeAreaId: 'area-hn',
        weightGrams: 200,
        insuranceValue: 200000,
      });
      expect(second).toEqual({
        fee: 28000,
        expectedDeliveryAt: new Date(1796400000 * 1000).toISOString(),
      });
      // Khi co districtId + legacyWardCode, gui cap ma cu de GHN tinh duoc ca fee lan leadtime.
      const firstBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as Record<
        string,
        unknown
      >;
      expect(firstBody).toMatchObject({ to_district_id: 1482, to_ward_code: '1A0101' });
    });

    it('trả null khi xã chưa có ánh xạ GHN (không gọi HTTP) và ném lỗi khi GHN trả phí sai định dạng', async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ code: 200, data: { total: -10 } }), { status: 200 }),
        );
      vi.stubGlobal('fetch', fetchMock);

      const findUnique = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({
        provinceName: 'Hồ Chí Minh',
        wardId: 1003001,
        wardName: 'Phường Bến Nghé',
        districtId: null,
        legacyWardCode: null,
      });
      const gateway = new GhnCarrierGateway(sandbox, {
        ghnAreaMapping: { findUnique },
      } as unknown as PrismaService);

      expect(
        await gateway.quoteFee({
          administrativeAreaId: 'area-missing',
          weightGrams: 200,
          insuranceValue: 100000,
        }),
      ).toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();

      await expect(
        gateway.quoteFee({
          administrativeAreaId: 'area-hcm',
          weightGrams: 200,
          insuranceValue: 100000,
        }),
      ).rejects.toThrow(ServiceUnavailableException);
    });
  });
});
