import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/core';

import {
  adminOrderErrorText,
  adminOrderKeys,
  formatPendingRefundError,
} from './admin-orders.api.js';
import { AdminOrderDetailPage } from './AdminOrderDetailPage.js';
import { AdminOrdersPage } from './AdminOrdersPage.js';
import { RefundQueuePage } from './RefundQueuePage.js';
import { base } from './test-support/order-fixture.js';

const { request, epoch } = vi.hoisted(() => ({ request: vi.fn(), epoch: { value: 1 } }));
vi.mock('@/features/account', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/account')>()),
  useAuth: () => ({
    user: { id: 'admin1', roles: ['ADMIN'] },
    authenticatedRequest: request,
    getSessionEpoch: () => epoch.value,
  }),
}));

/** jsdom chua co HTMLDialogElement.showModal: stub toi thieu, khong chung minh top layer. */
vi.mock('@/features/returns', async (original) => ({
  ...(await original<typeof import('@/features/returns')>()),
  useUploadReturnPhoto: () => async () => 'receipt-key',
}));
beforeAll(() => {
  const proto = HTMLDialogElement.prototype as HTMLDialogElement & { showModal(): void };
  if (typeof proto.showModal === 'function') return;
  proto.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  proto.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
});
beforeEach(() => {
  request.mockReset();
  epoch.value = 1;
});

function show(path: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/admin/refunds" element={<RefundQueuePage />} />
          <Route path="/admin/orders" element={<AdminOrdersPage />} />
          <Route path="/admin/orders/:id" element={<AdminOrderDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return client;
}

const apiError = (statusCode: number, message: string) =>
  new ApiError({ statusCode, code: 'TEST', message, path: '/x', timestamp: '' });

describe('PH-11 quản trị đơn hàng (ADR-038)', () => {
  it('UC-14.3/AC14 hàng đợi hiển thị cả đơn cần đối soát và tiền trả hàng', async () => {
    request.mockImplementation(async (path: string) => ({
      items: path.startsWith('/admin/returns')
        ? [
            {
              id: 'r1',
              orderCode: 'FRRETURN',
              refundAmount: '120000',
              refundMethod: 'BANK_TRANSFER',
            },
          ]
        : [
            {
              id: 'o1',
              orderCode: 'FRREVIEW',
              gateway: 'VNPAY',
              refundChannel: 'VOUCHER',
              reviewAmount: '230000',
            },
          ],
      totalPages: 1,
    }));
    show('/admin/refunds');
    expect(await screen.findByText('FRRETURN')).toBeInTheDocument();
    expect(await screen.findByText('FRREVIEW')).toBeInTheDocument();
    expect(screen.getByText('Mã giảm giá')).toBeInTheDocument();
    expect(
      screen
        .getAllByRole('link', { name: 'Xử lý hoàn tiền' })
        .map((link) => link.getAttribute('href')),
    ).toEqual(['/admin/orders/o1', '/admin/returns/r1']);
  });
  it('UC-12.1/AC7 mặc định tab Cần xử lý; đổi tab gửi bộ lọc trạng thái và hiện từng dòng', async () => {
    request.mockResolvedValue({
      items: [
        {
          id: 'o1',
          orderCode: 'FR261031ABCD1234',
          status: 'PENDING_CONFIRMATION',
          createdAt: '2026-10-31T03:00:00.000Z',
          customerEmail: 'khach@example.test',
          totalAmount: '230000.00',
          itemCount: 2,
          gateway: 'COD',
          paymentStatus: 'PENDING',
          refundedAmount: '0.00',
          refundPending: false,
        },
      ],
      total: 1,
      page: 1,
      pageSize: 20,
      totalPages: 1,
    });
    show('/admin/orders');
    expect(await screen.findByRole('link', { name: 'FR261031ABCD1234' })).toHaveAttribute(
      'href',
      '/admin/orders/o1',
    );
    expect(request.mock.calls[0]![0]).toContain('attention=true');
    fireEvent.click(screen.getByRole('button', { name: 'Chờ xác nhận COD' }));
    await waitFor(() =>
      expect(request.mock.calls.at(-1)![0]).toContain('status=PENDING_CONFIRMATION'),
    );
    expect(screen.getByRole('button', { name: 'Chờ xác nhận COD' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('UC-14.3/AC2 hoàn tiền một phần: hộp xác nhận điền sẵn số còn hoàn được, gửi số đã sửa và lý do', async () => {
    request.mockImplementation(async (path: string) => (path.endsWith('/refund') ? {} : base));
    show('/admin/orders/o1');
    fireEvent.click(await screen.findByRole('button', { name: 'Hoàn tiền VNPAY' }));
    const dialog = await screen.findByRole('dialog');
    const amount = within(dialog).getByRole('textbox', { name: /Số tiền hoàn/ });
    expect(amount).toHaveValue('230000.00');
    fireEvent.change(amount, { target: { value: '100000' } });
    fireEvent.change(within(dialog).getByRole('textbox', { name: /Lý do/ }), {
      target: { value: 'Thiếu phụ kiện' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hoàn tiền' }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith(
        '/admin/payments/p1/refund',
        expect.objectContaining({
          method: 'POST',
          body: { amount: '100000', reason: 'Thiếu phụ kiện' },
        }),
      ),
    );
    expect(await screen.findByText('Cổng đã xác nhận hoàn tiền.')).toBeInTheDocument();
  });

  it('ADR-111 cổng tắt hoàn tự động: hộp hoàn bắt nhập mã chuyển khoản hợp lệ rồi mới gửi', async () => {
    const manual = {
      ...base,
      ledgers: base.ledgers.map((ledger) => ({ ...ledger, refundMode: 'MANUAL' as const })),
    };
    request.mockImplementation(async (path: string) => (path.endsWith('/refund') ? {} : manual));
    show('/admin/orders/o1');
    fireEvent.click(await screen.findByRole('button', { name: 'Hoàn tiền VNPAY' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/chuyển khoản cho khách trước/)).toBeInTheDocument();
    const reference = within(dialog).getByRole('textbox', { name: /Mã giao dịch/ });
    fireEvent.change(reference, { target: { value: 'x y' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hoàn tiền' }));
    expect(within(dialog).getByText('Nhập nội dung trước khi xác nhận.')).toBeInTheDocument();
    expect(request).not.toHaveBeenCalledWith('/admin/payments/p1/refund', expect.anything());
    fireEvent.change(reference, { target: { value: 'FT26112001' } });
    fireEvent.change(within(dialog).getByLabelText('Ảnh biên lai'), {
      target: { files: [new File(['receipt'], 'receipt.png')] },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hoàn tiền' }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith(
        '/admin/payments/p1/refund',
        expect.objectContaining({
          method: 'POST',
          body: { amount: '230000.00', transferReference: 'FT26112001', receiptKey: 'receipt-key' },
        }),
      ),
    );
    expect(await screen.findByText('Đã ghi hoàn tay theo mã chuyển khoản.')).toBeInTheDocument();
  });

  it('UC-12.2/AC3 COD đang giao: giao thất bại bắt buộc lý do; chốt lệnh hoàn chỉ hiện khi chốt được', async () => {
    request.mockResolvedValue({
      ...base,
      status: 'PROCESSING',
      payments: [
        { id: 'c1', gateway: 'COD', reference: 'C1', status: 'PENDING', checkoutUrl: null },
      ],
      ledgers: [
        {
          ...base.ledgers[0]!,
          paymentId: 'c1',
          gateway: 'COD',
          status: 'PENDING',
          refundableAmount: null,
          refundMode: null,
        },
      ],
      actions: {
        confirmCod: false,
        startProcessing: false,
        cancelRefund: false,
        markDelivered: true,
        deliveryFailed: true,
      },
    });
    show('/admin/orders/o1');
    fireEvent.click(await screen.findByRole('button', { name: 'Đã giao, đã thu tiền' }));
    // Nut trong hop cung nhan voi nut tren trang.
    const delivered = await screen.findByRole('dialog');
    expect(
      within(delivered).getByRole('button', { name: 'Đã giao, đã thu tiền' }),
    ).toBeInTheDocument();
    fireEvent.click(within(delivered).getByRole('button', { name: 'Hủy' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /Hoàn tiền/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Chốt lệnh hoàn' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Giao thất bại' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ghi giao thất bại' }));
    expect(within(dialog).getByText('Nhập nội dung trước khi xác nhận.')).toBeInTheDocument();
    expect(request).not.toHaveBeenCalledWith('/admin/orders/o1/delivery-failed', expect.anything());
  });

  it('UC-14.3/AC9 hoàn tiền gặp 5xx: báo chưa xác định kết quả, không in lỗi thô, đọc lại đơn (ADR-039)', async () => {
    let refunds = 0;
    request.mockImplementation(async (path: string) => {
      if (!path.endsWith('/refund')) return base;
      refunds += 1;
      throw apiError(502, 'Bad Gateway');
    });
    show('/admin/orders/o1');
    fireEvent.click(await screen.findByRole('button', { name: 'Hoàn tiền VNPAY' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hoàn tiền' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Chưa xác định được kết quả: thao tác có thể đã được thực hiện/,
    );
    expect(screen.queryByText(/Bad Gateway/)).not.toBeInTheDocument();
    expect(refunds).toBe(1);
    await waitFor(() =>
      expect(request.mock.calls.filter(([path]) => path === '/admin/orders/o1')).toHaveLength(2),
    );
  });

  it('ADR-119 lệnh hoàn MoMo đang chờ: nút Kiểm tra trên cổng gọi refund/check và báo lý do khi cổng chưa xác nhận; lệnh cũ không có mã thì ẩn nút', async () => {
    const pending = (checkable: boolean) => ({
      ...base,
      status: 'CANCELLED',
      ledgers: [
        {
          ...base.ledgers[0]!,
          gateway: 'MOMO',
          refundableAmount: null,
          refundMode: null,
          pendingRefund: {
            id: 'i1',
            amount: '230000.00',
            createdAt: '2026-11-22T03:00:00.000Z',
            lastError: 'MoMo chưa phản hồi kết quả.',
            resolvable: true,
            checkable,
          },
        },
      ],
    });
    request.mockImplementation(async (path: string) =>
      path.endsWith('/refund/check')
        ? { settled: false, detail: 'MoMo chưa ghi nhận lệnh hoàn này (mã 1080).', order: base }
        : pending(true),
    );
    show('/admin/orders/o1');
    fireEvent.click(await screen.findByRole('button', { name: 'Kiểm tra trên cổng' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Kiểm tra trên cổng' }));
    expect(
      await screen.findByText('Chưa ghi sổ hoàn: MoMo chưa ghi nhận lệnh hoàn này (mã 1080).'),
    ).toBeInTheDocument();
    expect(request).toHaveBeenCalledWith(
      '/admin/payments/p1/refund/check',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('ADR-119 lệnh hoàn chờ không có mã lệnh bên cổng: chỉ còn Chốt lệnh hoàn', async () => {
    request.mockResolvedValue({
      ...base,
      status: 'CANCELLED',
      ledgers: [
        {
          ...base.ledgers[0]!,
          gateway: 'MOMO',
          refundableAmount: null,
          refundMode: null,
          pendingRefund: {
            id: 'i1',
            amount: '230000.00',
            createdAt: '2026-11-22T03:00:00.000Z',
            lastError: 'Cổng từ chối hoàn tiền (mã 1080).',
            resolvable: true,
            checkable: false,
          },
        },
      ],
    });
    show('/admin/orders/o1');
    expect(await screen.findByRole('button', { name: 'Chốt lệnh hoàn' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Kiểm tra trên cổng' })).not.toBeInTheDocument();
  });

  it('UC-14.2/AC13 đơn còn yêu cầu trả hàng chưa đóng (409 RETURN_OPEN): giữ câu của máy chủ và dẫn sang trang Trả hàng', async () => {
    request.mockImplementation(async (path: string) => {
      if (!path.endsWith('/refund')) return base;
      throw new ApiError({
        statusCode: 409,
        code: 'RETURN_OPEN',
        message: 'Đơn có yêu cầu trả hàng chưa đóng.',
        path: '/x',
        timestamp: '',
      });
    });
    show('/admin/orders/o1');
    fireEvent.click(await screen.findByRole('button', { name: 'Hoàn tiền VNPAY' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hoàn tiền' }));
    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Đơn có yêu cầu trả hàng chưa đóng.');
    expect(within(alert).getByRole('link', { name: 'Mở trang Trả hàng' })).toHaveAttribute(
      'href',
      '/admin/returns',
    );
  });

  it('UC-12.1/AC10 409 khác: không hiện link trang Trả hàng', async () => {
    request.mockImplementation(async (path: string) => {
      if (!path.endsWith('/refund')) return base;
      throw apiError(409, 'Đang có lệnh hoàn chờ kết quả.');
    });
    show('/admin/orders/o1');
    fireEvent.click(await screen.findByRole('button', { name: 'Hoàn tiền VNPAY' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hoàn tiền' }));
    await within(dialog).findByRole('alert');
    expect(within(dialog).queryByRole('link', { name: 'Mở trang Trả hàng' })).toBeNull();
  });

  it('UC-12.1/AC10 409 từ máy chủ: giữ câu nghiệp vụ của máy chủ và báo đã tải lại', async () => {
    request.mockImplementation(async (path: string) => {
      if (!path.endsWith('/refund')) return base;
      throw apiError(409, 'Đang có lệnh hoàn chờ kết quả.');
    });
    show('/admin/orders/o1');
    fireEvent.click(await screen.findByRole('button', { name: 'Hoàn tiền VNPAY' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hoàn tiền' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Đang có lệnh hoàn chờ kết quả. Hãy kiểm tra lại trạng thái đơn.',
    );
  });

  it('UC-14.3/AC10 đơn thu thừa: báo số đang giữ thừa; đơn không thừa thì không có dòng này', async () => {
    request.mockResolvedValue({ ...base, status: 'PAYMENT_REVIEW', surplusAmount: '230000.00' });
    const client = show('/admin/orders/o1');
    expect(await screen.findByText(/Đơn đang giữ thừa 230\.000/u)).toBeInTheDocument();

    request.mockResolvedValue(base);
    await act(() => client.invalidateQueries());
    await waitFor(() => expect(screen.queryByText(/Đơn đang giữ thừa/u)).not.toBeInTheDocument());
  });
});

describe('UC-02.1/AC6, AC8 — bảo vệ dữ liệu admin dùng chung (#57)', () => {
  it('không bắt đầu POST đã xếp hàng nếu epoch đổi trước khi mutationFn chạy', async () => {
    request.mockResolvedValue({ ...base, actions: { ...base.actions, markDelivered: true } });
    show('/admin/orders/o1');
    fireEvent.click(await screen.findByRole('button', { name: 'Đã giao' }));
    const dialog = await screen.findByRole('dialog');
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Đã giao' }));
      epoch.value += 1;
    });
    expect(request.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(0);
  });

  it.each(['detail', 'list'] as const)(
    'UC-12.1/AC8 GET %s nhận 403 phải ẩn dữ liệu khách và xóa cache',
    async (source) => {
      const page = {
        items: [
          {
            ...base,
            itemCount: 1,
            paymentStatus: 'SUCCEEDED',
            gateway: 'VNPAY',
            refundedAmount: '0',
            refundPending: false,
          },
        ],
        total: 1,
        page: 1,
        pageSize: 20,
        totalPages: 1,
      };
      request.mockResolvedValue(source === 'detail' ? base : page);
      const client = show(source === 'detail' ? '/admin/orders/o1' : '/admin/orders');
      await screen.findByText(base.customerEmail);
      request.mockRejectedValue(apiError(403, 'Forbidden'));
      await act(async () => {
        await client.invalidateQueries({ queryKey: adminOrderKeys.all('admin1') });
      });
      expect(screen.queryByText(base.customerEmail)).not.toBeInTheDocument();
      expect(
        client
          .getQueriesData({ queryKey: adminOrderKeys.all('admin1') })
          .every(([, data]) => data === undefined),
      ).toBe(true);
      expect(screen.getByRole('heading', { name: 'Không đủ quyền truy cập' })).toBeInTheDocument();
    },
  );

  it('UC-02.1/AC14 đổi tab không giữ dòng của tập cũ trong khi GET mới chờ', async () => {
    request.mockResolvedValue({
      items: [
        {
          ...base,
          itemCount: 1,
          paymentStatus: 'SUCCEEDED',
          gateway: 'VNPAY',
          refundedAmount: '0',
          refundPending: false,
        },
      ],
      total: 1,
      page: 1,
      pageSize: 20,
      totalPages: 1,
    });
    show('/admin/orders?tab=delivered');
    await screen.findByRole('link', { name: base.orderCode });
    request.mockImplementation(() => new Promise(() => {}));
    fireEvent.click(screen.getByRole('button', { name: 'Chờ xác nhận COD' }));
    expect(screen.queryByRole('link', { name: base.orderCode })).not.toBeInTheDocument();
    expect(screen.getByText('Đang tải đơn hàng…')).toBeInTheDocument();
  });

  it('UC-PH02 mô phỏng vận chuyển gọi endpoint PATCH /admin/orders/:id/shipment/status (không lộ secret webhook ở client)', async () => {
    const orderWithShipment = {
      ...base,
      status: 'PROCESSING',
      shipment: {
        id: 's1',
        orderId: 'o1',
        carrierName: 'GHN',
        trackingNumber: 'GHN-SBX-12345678',
        status: 'PENDING' as const,
        isMock: true,
        createdAt: '2026-10-31T03:00:00.000Z',
        updatedAt: '2026-10-31T03:00:00.000Z',
      },
    };

    request.mockImplementation(async (path: string) => {
      if (path === '/admin/orders/o1') return orderWithShipment;
      if (path === '/admin/orders/o1/shipment/status') return { status: 'IN_TRANSIT' };
      return {};
    });

    show('/admin/orders/o1');
    const button = await screen.findByRole('button', { name: 'Mô phỏng: Shipper lấy hàng' });
    fireEvent.click(button);

    const dialog = screen.getByRole('dialog', {
      name: 'Cập nhật vận chuyển: Shipper lấy hàng',
    });
    expect(dialog).toBeInTheDocument();

    const submitBtn = within(dialog).getByRole('button', {
      name: 'Cập nhật vận chuyển: Shipper lấy hàng',
    });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      const patchCall = request.mock.calls.find(
        ([path, options]) =>
          path === '/admin/orders/o1/shipment/status' && options?.method === 'PATCH',
      );
      expect(patchCall).toBeDefined();
      expect(patchCall![1]?.body).toEqual({
        status: 'IN_TRANSIT',
        note: 'Shipper đã lấy hàng và đang giao (Mô phỏng Sandbox)',
      });
      // Không chứa header token bí mật ở client
      expect(patchCall![1]?.headers?.['x-carrier-token']).toBeUndefined();
    });
  });

  it('UC-PH02 vận đơn FAILED hiện nút "Hàng hoàn về kho", gửi PATCH status RETURNED', async () => {
    const failedShipment = {
      ...base,
      status: 'SHIPPED',
      shipment: {
        id: 's1',
        orderId: 'o1',
        carrierName: 'GHN',
        trackingNumber: 'GHN-SBX-12345678',
        status: 'FAILED' as const,
        isMock: true,
        createdAt: '2026-10-31T03:00:00.000Z',
        updatedAt: '2026-10-31T03:00:00.000Z',
      },
    };
    request.mockImplementation(async (path: string) => {
      if (path === '/admin/orders/o1') return failedShipment;
      if (path === '/admin/orders/o1/shipment/status') return { status: 'RETURNED' };
      return {};
    });

    show('/admin/orders/o1');
    fireEvent.click(await screen.findByRole('button', { name: 'Mô phỏng: Hàng hoàn về kho' }));
    const title = 'Cập nhật vận chuyển: Hàng hoàn về kho';
    fireEvent.click(
      within(screen.getByRole('dialog', { name: title })).getByRole('button', { name: title }),
    );

    await waitFor(() => {
      const patchCall = request.mock.calls.find(
        ([path, options]) =>
          path === '/admin/orders/o1/shipment/status' && options?.method === 'PATCH',
      );
      expect(patchCall).toBeDefined();
      expect(patchCall![1]?.body).toEqual({
        status: 'RETURNED',
        note: 'Hàng đã hoàn về kho (Mô phỏng Sandbox)',
      });
    });
  });

  it('UC-PH02 khi GHN Sandbox đã cấu hình, hiện nút tạo GHN + dự phòng mô phỏng và nút Đồng bộ từ GHN cho vận đơn thật', async () => {
    request.mockImplementation(async (path: string) => {
      if (path === '/admin/orders/shipping/config') {
        return { ghnConfigured: true, mode: 'GHN_SANDBOX' };
      }
      if (path === '/admin/orders/o1') {
        return { ...base, status: 'PROCESSING', shipment: null };
      }
      if (path === '/admin/orders/o1/shipment') {
        return {
          id: 's1',
          orderId: 'o1',
          carrierName: 'GHN',
          trackingNumber: 'GHN-SBX-FALLBACK',
          status: 'PENDING',
          isMock: true,
          fallbackUsed: true,
          fallbackReason: 'GHN timeout',
        };
      }
      return {};
    });

    show('/admin/orders/o1');
    const ghnBtn = await screen.findByRole('button', { name: 'Tạo vận đơn GHN (Sandbox)' });
    expect(
      screen.getByRole('button', { name: 'Tạo vận đơn mô phỏng (Dự phòng)' }),
    ).toBeInTheDocument();

    fireEvent.click(ghnBtn);
    const confirmBtn = within(
      screen.getByRole('dialog', { name: 'Tạo vận đơn GHN (Sandbox)' }),
    ).getByRole('button', { name: 'Tạo vận đơn GHN (Sandbox)' });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      const postCall = request.mock.calls.find(
        ([path, opts]) => path === '/admin/orders/o1/shipment' && opts?.method === 'POST',
      );
      expect(postCall?.[1]?.body).toEqual({ carrierName: 'GHN', mode: 'AUTO' });
    });
    expect(await screen.findByText(/tự động dự phòng sang vận đơn mô phỏng/)).toBeInTheDocument();
  });

  it('UC-PH02 vận đơn GHN thật (isMock=false) hiện nút Đồng bộ từ GHN', async () => {
    request.mockImplementation(async (path: string) => {
      if (path === '/admin/orders/shipping/config') {
        return { ghnConfigured: true, mode: 'GHN_SANDBOX' };
      }
      if (path === '/admin/orders/o1') {
        return {
          ...base,
          status: 'SHIPPED',
          actions: {
            ...base.actions,
            markDelivered: true,
            deliveryFailed: true,
          },
          shipment: {
            id: 's-real',
            carrierName: 'GHN',
            trackingNumber: 'L4GHN999',
            status: 'IN_TRANSIT',
            isMock: false,
            carrierStatus: 'delivering',
            statusNote: 'Shipper đang giao',
            createdAt: '2026-11-16T03:00:00.000Z',
            updatedAt: '2026-11-16T03:10:00.000Z',
          },
        };
      }
      if (path === '/admin/orders/o1/shipment/sync') {
        return { status: 'DELIVERED', carrierStatus: 'delivered' };
      }
      return {};
    });

    show('/admin/orders/o1');
    const syncButton = await screen.findByRole('button', { name: 'Đồng bộ từ GHN' });
    // Vận đơn GHN thật (isMock=false) tuyệt đối không hiển thị các nút mô phỏng hay chốt tay cũ.
    expect(screen.queryByRole('button', { name: /Mô phỏng:/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Đã giao/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Giao thất bại' })).not.toBeInTheDocument();
    fireEvent.click(syncButton);
    const title = 'Đồng bộ trạng thái từ GHN Sandbox';
    fireEvent.click(
      within(screen.getByRole('dialog', { name: title })).getByRole('button', { name: title }),
    );

    await waitFor(() => {
      const syncCall = request.mock.calls.find(
        ([path, opts]) => path === '/admin/orders/o1/shipment/sync' && opts?.method === 'POST',
      );
      expect(syncCall).toBeDefined();
    });
  });

  it('UC-12.2/AC11 vận đơn GHN chưa lấy hàng: nút Huỷ đơn bắt nhập lý do rồi gửi POST cancel-with-carrier', async () => {
    request.mockImplementation(async (path: string) => {
      if (path === '/admin/orders/shipping/config') {
        return { ghnConfigured: true, mode: 'GHN_SANDBOX' };
      }
      if (path === '/admin/orders/o1') {
        return {
          ...base,
          status: 'PROCESSING',
          actions: { ...base.actions, cancelWithCarrier: true },
          shipment: {
            id: 's-real',
            carrierName: 'GHN',
            trackingNumber: 'L145CANCEL',
            status: 'PENDING',
            isMock: false,
            carrierStatus: 'ready_to_pick',
            createdAt: '2026-11-29T03:00:00.000Z',
            updatedAt: '2026-11-29T03:00:00.000Z',
          },
        };
      }
      return {};
    });

    show('/admin/orders/o1');
    fireEvent.click(await screen.findByRole('button', { name: 'Huỷ đơn (huỷ vận đơn GHN)' }));
    expect(screen.queryByRole('button', { name: 'Yêu cầu GHN giao lại' })).not.toBeInTheDocument();
    const dialog = screen.getByRole('dialog', { name: 'Huỷ đơn (huỷ vận đơn GHN)' });
    const confirm = within(dialog).getByRole('button', { name: 'Huỷ đơn (huỷ vận đơn GHN)' });
    expect(within(dialog).getByText('Nhập nội dung trước khi xác nhận.')).toBeVisible();
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Khách gọi huỷ' } });
    fireEvent.click(confirm);

    await waitFor(() => {
      const call = request.mock.calls.find(
        ([path, opts]) =>
          path === '/admin/orders/o1/cancel-with-carrier' && opts?.method === 'POST',
      );
      expect(call?.[1]?.body).toEqual({ reason: 'Khách gọi huỷ' });
    });
  });

  it('UC-12.2/AC13 vận đơn GHN đang lưu kho hiện nút giao lại và hoàn về shop', async () => {
    request.mockImplementation(async (path: string) => {
      if (path === '/admin/orders/shipping/config') {
        return { ghnConfigured: true, mode: 'GHN_SANDBOX' };
      }
      if (path === '/admin/orders/o1') {
        return {
          ...base,
          status: 'SHIPPED',
          shipment: {
            id: 's-real',
            carrierName: 'GHN',
            trackingNumber: 'L145AGAIN',
            status: 'IN_TRANSIT',
            isMock: false,
            carrierStatus: 'storing',
            createdAt: '2026-11-29T03:00:00.000Z',
            updatedAt: '2026-11-29T03:00:00.000Z',
          },
        };
      }
      return {};
    });

    show('/admin/orders/o1');
    expect(await screen.findByRole('button', { name: 'Yêu cầu GHN hoàn về shop' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Yêu cầu GHN giao lại' }));
    const title = 'Yêu cầu GHN giao lại';
    fireEvent.click(
      within(screen.getByRole('dialog', { name: title })).getByRole('button', { name: title }),
    );

    await waitFor(() => {
      const call = request.mock.calls.find(
        ([path, opts]) => path === '/admin/orders/o1/shipment/redeliver' && opts?.method === 'POST',
      );
      expect(call).toBeDefined();
    });
  });

  it('R3-P2.3: vận đơn GHN bị hủy trước lúc lấy hàng (cancel) hiện nút tạo vận đơn thay thế và Giao thất bại, ẩn Đồng bộ từ GHN và Đã giao', async () => {
    request.mockImplementation(async (path: string) => {
      if (path === '/admin/orders/shipping/config') {
        return { ghnConfigured: true, mode: 'GHN_SANDBOX' };
      }
      if (path === '/admin/orders/o1') {
        return {
          ...base,
          status: 'PROCESSING',
          actions: {
            ...base.actions,
            markDelivered: false,
            deliveryFailed: true,
          },
          shipment: {
            id: 's-cancel',
            carrierName: 'GHN',
            trackingNumber: 'L4CANCEL',
            status: 'FAILED',
            isMock: false,
            carrierStatus: 'cancel',
            statusNote: 'Vận đơn đã bị hủy trên GHN',
            createdAt: '2026-11-20T01:00:00.000Z',
            updatedAt: '2026-11-20T01:05:00.000Z',
          },
        };
      }
      return {};
    });

    show('/admin/orders/o1');
    expect(
      await screen.findByRole('button', { name: 'Tạo vận đơn GHN thay thế' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Tạo vận đơn mô phỏng (Dự phòng)' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Giao thất bại' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Đồng bộ từ GHN' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Đã giao/ })).not.toBeInTheDocument();
  });

  it('R3-P1.1: vận đơn ở trạng thái chờ đối soát create_uncertain hoặc creating#<attemptId> chỉ hiện nút Đối soát / tạo lại vận đơn GHN, ẩn Đồng bộ và nút mô phỏng', async () => {
    request.mockImplementation(async (path: string) => {
      if (path === '/admin/orders/shipping/config') {
        return { ghnConfigured: true, mode: 'GHN_SANDBOX' };
      }
      if (path === '/admin/orders/o1') {
        return {
          ...base,
          status: 'CONFIRMED',
          actions: {
            ...base.actions,
            startProcessing: false,
            cancelRefund: false,
            markDelivered: false,
            deliveryFailed: false,
          },
          shipment: {
            id: 's-uncertain',
            carrierName: 'GHN',
            trackingNumber: null,
            status: 'PENDING',
            isMock: false,
            carrierStatus: 'creating#a1b2c3d4',
            statusNote: 'Đang khởi tạo vận đơn trên GHN Sandbox...',
            createdAt: '2026-11-20T01:00:00.000Z',
            updatedAt: '2026-11-20T01:01:00.000Z',
          },
        };
      }
      return {};
    });

    show('/admin/orders/o1');
    expect(
      await screen.findByRole('button', { name: 'Đối soát / tạo lại vận đơn GHN' }),
    ).toBeInTheDocument();
    expect(screen.getByText('creating (đang khởi tạo trên GHN)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Đồng bộ từ GHN' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Tạo vận đơn mô phỏng (Dự phòng)' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Mô phỏng:/ })).not.toBeInTheDocument();
  });

  it('UC-12/UX-12 dịch pendingRefund.lastError tiếng Anh kỹ thuật sang tiếng Việt dễ hiểu', async () => {
    const timedOutRefund = {
      ...base,
      status: 'PAID',
      ledgers: [
        {
          ...base.ledgers[0]!,
          gateway: 'VNPAY',
          paymentStatus: 'SUCCEEDED',
          pendingRefund: {
            id: 'tx-ref-1',
            amount: '230000.00',
            createdAt: '2026-10-31T03:00:00.000Z',
            lastError: 'The operation was aborted due to timeout',
            resolvable: true,
          },
        },
      ],
    };
    request.mockImplementation(async (path: string) => {
      if (path === '/admin/orders/o1') return timedOutRefund;
      return {};
    });

    show('/admin/orders/o1');
    const notice = await screen.findByText(/Hết thời gian chờ phản hồi từ cổng thanh toán/i);
    expect(notice).toBeInTheDocument();
    expect(notice.textContent).not.toContain('aborted due to timeout');
  });

  it('formatPendingRefundError dong bo cac ma loi Node fetch (UND_ERR_*, EAI_AGAIN, socket hang up)', () => {
    expect(formatPendingRefundError('UND_ERR_CONNECT_TIMEOUT')).toBe(
      'Hết thời gian chờ phản hồi từ cổng thanh toán.',
    );
    expect(formatPendingRefundError('UND_ERR_HEADERS_TIMEOUT')).toBe(
      'Hết thời gian chờ phản hồi từ cổng thanh toán.',
    );
    expect(formatPendingRefundError('getaddrinfo EAI_AGAIN sandbox.vnpayment.vn')).toBe(
      'Không thể kết nối tới cổng thanh toán.',
    );
    expect(formatPendingRefundError('socket hang up')).toBe(
      'Không thể kết nối tới cổng thanh toán.',
    );
  });

  it('BUG-087 adminOrderErrorText khong bao 400 cua mutation la Khong tim thay don hang', () => {
    const err400 = new ApiError({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Số tiền hoàn không hợp lệ.',
      path: '/api/admin/payments/p1/refund',
      timestamp: '2026-11-13T00:00:00.000Z',
    });
    expect(adminOrderErrorText(err400, 'mutation')).toBe('Số tiền hoàn không hợp lệ.');
    expect(adminOrderErrorText(err400, 'list')).toBe('Bộ lọc đơn hàng không hợp lệ.');
  });

  it('UC-12.2/AC8 vận đơn GHN thật có nút In nhãn A5, bấm thì mở trang in GHN ở tab mới', async () => {
    request.mockImplementation(async (path: string) => {
      if (path === '/admin/orders/shipping/config') {
        return { ghnConfigured: true, mode: 'GHN_SANDBOX', mockAllowed: true };
      }
      if (path === '/admin/orders/o1') {
        return {
          ...base,
          status: 'PROCESSING',
          shipment: {
            id: 's-real',
            carrierName: 'GHN',
            trackingNumber: 'L81LABEL',
            status: 'PENDING',
            isMock: false,
            carrierStatus: 'ready_to_pick',
          },
        };
      }
      if (path === '/admin/orders/o1/shipment/label') {
        return { url: 'https://dev-online-gateway.ghn.vn/a5/public-api/printA5?token=t1' };
      }
      return {};
    });
    const tab = { opener: {} as unknown, location: { href: '' }, close: vi.fn() };
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
    try {
      show('/admin/orders/o1');
      fireEvent.click(await screen.findByRole('button', { name: 'In nhãn A5' }));
      await waitFor(() =>
        expect(tab.location.href).toBe(
          'https://dev-online-gateway.ghn.vn/a5/public-api/printA5?token=t1',
        ),
      );
      expect(openSpy).toHaveBeenCalledWith('', '_blank');
      expect(tab.opener).toBeNull();
    } finally {
      openSpy.mockRestore();
    }
  });

  it('UC-12.2/AC10 production (mockAllowed=false) ẩn nút tạo vận đơn mô phỏng', async () => {
    request.mockImplementation(async (path: string) => {
      if (path === '/admin/orders/shipping/config') {
        return { ghnConfigured: true, mode: 'GHN_SANDBOX', mockAllowed: false };
      }
      if (path === '/admin/orders/o1') {
        return { ...base, status: 'PROCESSING', shipment: null };
      }
      return {};
    });

    show('/admin/orders/o1');
    expect(await screen.findByRole('button', { name: 'Tạo vận đơn GHN (Sandbox)' })).toBeEnabled();
    expect(
      screen.queryByRole('button', { name: 'Tạo vận đơn mô phỏng (Dự phòng)' }),
    ).not.toBeInTheDocument();
  });

  it('PH-02 Issue #194: hiển thị Cước hãng (GHN / Biểu phí dự phòng) và Dự kiến giao (lúc đặt) trên chi tiết đơn quản trị', async () => {
    request.mockImplementation(async (path: string) => {
      if (path === '/admin/orders/shipping/config') {
        return { ghnConfigured: true, mode: 'GHN_SANDBOX', mockAllowed: true };
      }
      if (path === '/admin/orders/o1') {
        return {
          ...base,
          shippingFeeAmount: '0.00',
          carrierShippingFee: '38000.00',
          shippingFeeSource: 'GHN',
          estimatedDeliveryAt: '2026-12-08T10:00:00.000Z',
          shipment: null,
        };
      }
      return {};
    });

    const client = show('/admin/orders/o1');
    expect(await screen.findByText('Cước hãng (GHN)')).toBeInTheDocument();
    expect(screen.getByText(/38\.000/)).toBeInTheDocument();
    expect(screen.getByText('Dự kiến giao (lúc đặt)')).toBeInTheDocument();
    client.clear();
    cleanup();

    request.mockImplementation(async (path: string) => {
      if (path === '/admin/orders/shipping/config') {
        return { ghnConfigured: false, mode: 'MOCK_ONLY', mockAllowed: true };
      }
      if (path === '/admin/orders/o1') {
        return {
          ...base,
          shippingFeeAmount: '30000.00',
          carrierShippingFee: '30000.00',
          shippingFeeSource: 'RATE_TABLE',
          estimatedDeliveryAt: null,
          shipment: null,
        };
      }
      return {};
    });

    show('/admin/orders/o1');
    expect(await screen.findByText('Cước hãng (Biểu phí dự phòng)')).toBeInTheDocument();
  });

  it('đơn khách vãng lai (userId: null) hiển thị sự kiện actorUserId: null là hệ thống, không nhầm thành khách', async () => {
    request.mockImplementation(async (path: string) => {
      if (path === '/admin/orders/shipping/config') {
        return { ghnConfigured: false, mode: 'MOCK_ONLY', mockAllowed: true };
      }
      if (path === '/admin/orders/o1') {
        return {
          ...base,
          userId: null,
          history: [
            {
              status: 'PROCESSING',
              note: 'Webhook GHN tự động cập nhật',
              actorUserId: null,
              at: '2026-12-26T01:00:00.000Z',
            },
          ],
        };
      }
      return {};
    });

    show('/admin/orders/o1');
    expect(await screen.findByText(/· hệ thống/)).toBeInTheDocument();
    expect(screen.queryByText(/· khách/)).not.toBeInTheDocument();
  });
});
