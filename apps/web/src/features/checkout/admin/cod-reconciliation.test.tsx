import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/core';

import type { CodReconciliationRow } from './cod-reconciliation.api.js';
import { CodReconciliationPage } from './CodReconciliationPage.js';

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('@/features/account', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/account')>()),
  useAuth: () => ({
    user: { id: 'admin1' },
    authenticatedRequest: request,
    getSessionEpoch: () => 1,
  }),
}));

/** jsdom chua co HTMLDialogElement.showModal: stub toi thieu. */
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
// Than co ngoac: mockReset tra ve chinh mock, vitest se goi gia tri tra ve nhu hook don dep.
beforeEach(() => {
  request.mockReset();
});

const row = (overrides: Partial<CodReconciliationRow> = {}): CodReconciliationRow => ({
  orderId: 'o1',
  orderCode: 'FR2611290001',
  trackingNumber: 'L146DIFF',
  expectedAmount: '250000.00',
  carrierCodAmount: '240000.00',
  carrierFailedAmount: '0.00',
  carrierCollected: true,
  carrierCollectedAt: '2026-11-28T09:00:00.000Z',
  carrierTransferred: false,
  carrierTransferredAt: null,
  status: 'MISMATCH',
  issue: 'AMOUNT_DIFF',
  checkedAt: '2026-11-29T03:00:00.000Z',
  resolvedAt: null,
  resolutionNote: null,
  ...overrides,
});
const page = (items: CodReconciliationRow[]) => ({
  items,
  total: items.length,
  page: 1,
  pageSize: 20,
  totalPages: 1,
  counts: { PENDING: 2, AWAITING_TRANSFER: 1, MATCHED: 5, MISMATCH: items.length, RESOLVED: 0 },
});

function show() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <CodReconciliationPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('PH-02 đối soát thu hộ GHN (viec 146)', () => {
  it('UC-12.2/AC14 mặc định mở tab Đang lệch, hiện số tiền hai bên, lý do lệch và số dòng từng tab', async () => {
    request.mockResolvedValue(page([row()]));
    show();
    const table = await screen.findByRole('table');
    expect(request).toHaveBeenCalledWith(
      '/admin/cod-reconciliations?status=MISMATCH&page=1&pageSize=20',
      expect.anything(),
    );
    expect(within(table).getByRole('link', { name: 'FR2611290001' })).toHaveAttribute(
      'href',
      '/admin/orders/o1',
    );
    expect(within(table).getByText('Số tiền thu hộ trên GHN khác số shop cần thu')).toBeVisible();
    expect(within(table).getByText('Đã thu, chưa chuyển')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Chờ thu (2)' })).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: 'Tất cả' }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith(
        '/admin/cod-reconciliations?page=1&pageSize=20',
        expect.anything(),
      ),
    );
  });

  it('UC-12.2/AC16 đánh dấu đã xử lý bắt buộc ghi chú, gửi ghi chú rồi tải lại danh sách', async () => {
    request.mockImplementation(async (path: string) =>
      path.endsWith('/resolve') ? row({ status: 'RESOLVED' }) : page([row()]),
    );
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Đánh dấu đã xử lý' }));
    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Đánh dấu đã xử lý' });
    expect(confirm).toBeDisabled();
    expect(
      within(dialog).getByText(/tiền, sổ thanh toán và trạng thái đơn giữ nguyên/),
    ).toBeVisible();

    fireEvent.change(within(dialog).getByRole('textbox'), {
      target: { value: '  GHN xác nhận thu thiếu  ' },
    });
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/admin/cod-reconciliations/o1/resolve', {
        method: 'POST',
        body: { note: 'GHN xác nhận thu thiếu' },
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const listCalls = request.mock.calls.filter(([path]) => String(path).includes('?'));
    expect(listCalls.length).toBeGreaterThanOrEqual(2);
  });

  it('UC-12.2/AC16 xử lý dòng cuối của trang 2 làm còn một trang: tự về trang 1, không kẹt trang rỗng', async () => {
    let resolved = false;
    request.mockImplementation(async (path: string) => {
      if (path.endsWith('/resolve')) {
        resolved = true;
        return row({ status: 'RESOLVED' });
      }
      if (path.includes('page=2')) {
        return resolved
          ? { ...page([]), page: 2, total: 20, totalPages: 1 }
          : {
              ...page([row({ orderId: 'o21', orderCode: 'FR2611290021' })]),
              page: 2,
              total: 21,
              totalPages: 2,
            };
      }
      return { ...page([row()]), total: resolved ? 20 : 21, totalPages: resolved ? 1 : 2 };
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Trang sau' }));
    expect(await screen.findByRole('link', { name: 'FR2611290021' })).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: 'Đánh dấu đã xử lý' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'đã xử lý' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Đánh dấu đã xử lý' }));

    await waitFor(() =>
      expect(request).toHaveBeenLastCalledWith(
        '/admin/cod-reconciliations?status=MISMATCH&page=1&pageSize=20',
        expect.anything(),
      ),
    );
    expect(await screen.findByRole('link', { name: 'FR2611290001' })).toBeVisible();
  });

  it('UC-12.2/AC14 hỏi lại GHN lỗi thì hiện thông báo của máy chủ', async () => {
    request.mockImplementation(async (path: string) => {
      if (path.endsWith('/recheck')) {
        throw new ApiError({
          statusCode: 503,
          code: 'TEST',
          message: 'GHN chưa trả dữ liệu tiền thu hộ của vận đơn này.',
          path: '/x',
          timestamp: '',
        });
      }
      return page([row()]);
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Hỏi lại GHN' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'GHN chưa trả dữ liệu tiền thu hộ của vận đơn này.',
    );
  });

  it.each(['resolve', 'recheck'] as const)(
    'UC-12.2/AC16 máy chủ trả 403 khi %s (vừa mất vai ADMIN): đóng khu quản trị, không giữ bảng đối soát',
    async (action) => {
      request.mockImplementation(async (path: string) => {
        if (path.endsWith(`/${action}`)) {
          throw new ApiError({
            statusCode: 403,
            code: 'FORBIDDEN',
            message: 'Forbidden resource',
            path: '/x',
            timestamp: '',
          });
        }
        return page([row()]);
      });
      show();
      if (action === 'recheck') {
        fireEvent.click(await screen.findByRole('button', { name: 'Hỏi lại GHN' }));
      } else {
        fireEvent.click(await screen.findByRole('button', { name: 'Đánh dấu đã xử lý' }));
        const dialog = await screen.findByRole('dialog');
        fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'đã xử lý' } });
        fireEvent.click(within(dialog).getByRole('button', { name: 'Đánh dấu đã xử lý' }));
      }
      expect(await screen.findByRole('heading', { name: 'Không đủ quyền truy cập' })).toBeVisible();
      expect(screen.queryByRole('table')).not.toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    },
  );
});
