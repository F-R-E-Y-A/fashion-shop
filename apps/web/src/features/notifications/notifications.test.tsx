import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { adminAccessGeneration, useAdminForbidden } from '@/features/account';

import {
  getNotifications,
  isForbiddenError,
  markAllNotificationsRead,
  markNotificationRead,
  notificationKeys,
} from './api/notifications.api.js';
import { NotificationBell } from './components/NotificationBell.js';
import { openNotificationChannel } from './notification-updates.js';
import { NotificationPage } from './pages/NotificationPage.js';

const mockApiGet = vi.fn();
const mockApiPatch = vi.fn();
const mockApiPost = vi.fn();
const mockRequest = vi.fn();
type StreamConsumer = (body: ReadableStream<Uint8Array>) => Promise<void>;
const mockStream =
  vi.fn<
    (
      path: string,
      options: { signal: AbortSignal; headers?: Record<string, string> },
      consume: StreamConsumer,
    ) => Promise<void>
  >();
const sessionEpoch = () => 1;
let enableStream = false;
let enableRequest = false;
const mockUser = { id: 'u-1', email: 'user@example.test', roles: ['CUSTOMER'] };

vi.mock('@/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/core')>();
  return {
    ...actual,
    apiGet: (...args: unknown[]) => mockApiGet(...args),
    apiPatch: (...args: unknown[]) => mockApiPatch(...args),
    apiPost: (...args: unknown[]) => mockApiPost(...args),
  };
});

vi.mock('@/features/account', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/account')>();
  return {
    ...actual,
    useAuth: () => ({
      user: mockUser,
      authenticatedRequest: enableRequest ? mockRequest : undefined,
      authenticatedStream: enableStream ? mockStream : undefined,
      getSessionEpoch: sessionEpoch,
    }),
  };
});

function renderWithClient(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('NotificationBell', () => {
  beforeEach(() => {
    mockApiGet.mockReset();
    mockApiPatch.mockReset();
    mockApiPost.mockReset();
    mockStream.mockReset();
    mockRequest.mockReset();
    enableStream = false;
    enableRequest = false;
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('hiển thị chuông thông báo và số lượng chưa đọc', async () => {
    mockApiGet.mockResolvedValueOnce({
      items: [
        {
          id: 'n-1',
          type: 'ORDER_STATUS_CHANGED',
          title: 'Đơn hàng đã được xác nhận',
          message: 'Đơn hàng FR123456 đã được xác nhận',
          link: '/tai-khoan/don-hang/o-1',
          isRead: false,
          createdAt: new Date().toISOString(),
        },
      ],
      unreadCount: 1,
    });

    renderWithClient(<NotificationBell />);

    const button = await screen.findByRole('button', {
      name: /Thông báo \(1 chưa đọc\)/,
    });
    expect(button).toBeInTheDocument();
    expect(screen.getByText('1')).toBeInTheDocument();
  });

  it('mở danh sách thông báo khi click vào chuông', async () => {
    const user = userEvent.setup();
    mockApiGet.mockResolvedValueOnce({
      items: [
        {
          id: 'n-1',
          type: 'ORDER_STATUS_CHANGED',
          title: 'Đơn hàng đang giao',
          message: 'Kiện hàng đang trên đường tới bạn',
          link: '/tai-khoan/don-hang/o-1',
          isRead: false,
          createdAt: new Date().toISOString(),
        },
      ],
      unreadCount: 1,
    });

    renderWithClient(<NotificationBell />);

    const button = await screen.findByRole('button', {
      name: /Thông báo/,
    });
    await user.click(button);

    expect(screen.getByRole('dialog', { name: 'Danh sách thông báo' })).toBeInTheDocument();
    expect(screen.getByText('Đơn hàng đang giao')).toBeInTheDocument();
    expect(screen.getByText('Kiện hàng đang trên đường tới bạn')).toBeInTheDocument();
  });

  it('cho phép đánh dấu tất cả đã đọc', async () => {
    const user = userEvent.setup();
    mockApiGet.mockResolvedValue({
      items: [
        {
          id: 'n-1',
          type: 'ORDER_STATUS_CHANGED',
          title: 'Đơn hàng mới',
          message: 'Nội dung thông báo',
          link: null,
          isRead: false,
          createdAt: new Date().toISOString(),
        },
      ],
      unreadCount: 1,
    });
    mockApiPost.mockResolvedValueOnce({ count: 1 });

    renderWithClient(<NotificationBell />);

    const button = await screen.findByRole('button', { name: /Thông báo/ });
    await user.click(button);

    const markAllBtn = screen.getByRole('button', { name: 'Đánh dấu tất cả đã đọc' });
    await user.click(markAllBtn);

    await waitFor(() => {
      expect(mockApiPost).toHaveBeenCalledWith('/notifications/mark-all-read');
    });
  });

  it('click vào thông báo chưa đọc sẽ gửi yêu cầu đánh dấu đã đọc', async () => {
    const user = userEvent.setup();
    mockApiGet.mockResolvedValue({
      items: [
        {
          id: 'n-2',
          type: 'ORDER_STATUS_CHANGED',
          title: 'Giao hàng thành công',
          message: 'Cảm ơn bạn đã mua sắm',
          link: '/tai-khoan/don-hang/o-2',
          isRead: false,
          createdAt: new Date().toISOString(),
        },
      ],
      unreadCount: 1,
    });
    mockApiPatch.mockResolvedValueOnce({ id: 'n-2', isRead: true });

    renderWithClient(<NotificationBell />);

    const button = await screen.findByRole('button', { name: /Thông báo/ });
    await user.click(button);

    const itemBtn = screen.getByRole('button', { name: /Giao hàng thành công/ });
    await user.click(itemBtn);

    await waitFor(() => {
      expect(mockApiPatch).toHaveBeenCalledWith('/notifications/n-2/read');
    });
  });

  it('hiển thị trạng thái rỗng khi không có thông báo', async () => {
    const user = userEvent.setup();
    mockApiGet.mockResolvedValueOnce({
      items: [],
      unreadCount: 0,
    });

    renderWithClient(<NotificationBell />);

    const button = await screen.findByRole('button', { name: /Thông báo \(0 chưa đọc\)/ });
    await user.click(button);

    expect(screen.getByText('Bạn chưa có thông báo nào')).toBeInTheDocument();
  });

  it('gọi đúng endpoint admin khi isAdmin = true', async () => {
    mockApiGet.mockResolvedValueOnce({
      items: [],
      unreadCount: 0,
    });

    renderWithClient(<NotificationBell isAdmin />);

    await waitFor(() => {
      expect(mockApiGet).toHaveBeenCalledWith('/admin/notifications', undefined, expect.anything());
    });
  });

  it('xử lý an toàn khi API trả 401 Unauthorized (không crash, hiển thị 0 chưa đọc)', async () => {
    mockApiGet.mockRejectedValueOnce({
      statusCode: 401,
      code: 'UNAUTHORIZED',
      message: 'Phiên đăng nhập đã hết hạn',
    });

    renderWithClient(<NotificationBell />);

    const button = await screen.findByRole('button', { name: /Thông báo \(0 chưa đọc\)/ });
    expect(button).toBeInTheDocument();
    expect(screen.queryByText('1')).not.toBeInTheDocument();
  });

  it('không tự động tải thông báo trước khi mở nếu autoFetch = false', async () => {
    renderWithClient(<NotificationBell autoFetch={false} />);
    expect(mockApiGet).not.toHaveBeenCalled();

    const user = userEvent.setup();
    mockApiGet.mockResolvedValueOnce({
      items: [],
      unreadCount: 0,
    });

    const button = screen.getByRole('button', { name: /Thông báo \(0 chưa đọc\)/ });
    await user.click(button);

    await waitFor(() => {
      expect(mockApiGet).toHaveBeenCalled();
    });
  });

  it('quản lý bàn phím và focus: mở hộp chuyển focus vào trong, giữ Tab vòng kín và Escape trả focus về chuông', async () => {
    const user = userEvent.setup();
    mockApiGet.mockResolvedValue({
      items: [
        {
          id: 'n-1',
          type: 'ORDER_STATUS_CHANGED',
          title: 'Thông báo 1',
          message: 'Nội dung 1',
          link: '/don-hang/o-1',
          isRead: false,
          createdAt: new Date().toISOString(),
        },
      ],
      unreadCount: 1,
    });

    renderWithClient(<NotificationBell />);

    const bellBtn = await screen.findByRole('button', { name: /Thông báo \(1 chưa đọc\)/ });
    await user.click(bellBtn);

    const markAllBtn = screen.getByRole('button', { name: 'Đánh dấu tất cả đã đọc' });
    const itemBtn = screen.getByRole('button', { name: /Thông báo 1/ });

    // Khi mở hộp, focus chuyển vào nút đầu tiên trong dialog
    expect(markAllBtn).toHaveFocus();

    const inbox = screen.getByRole('link', { name: 'Xem tất cả thông báo' });
    expect(inbox).toHaveAttribute('href', '/thong-bao');
    await user.tab();
    expect(itemBtn).toHaveFocus();
    await user.tab();
    expect(inbox).toHaveFocus();
    await user.tab();
    expect(markAllBtn).toHaveFocus();

    await user.tab({ shift: true });
    expect(inbox).toHaveFocus();

    // Bấm Escape đóng hộp và trả focus về nút chuông
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(bellBtn).toHaveFocus();
  });

  it('UC-15.1/AC2 nhận SSE theo chunk, hiện toast và reconnect với Last-Event-ID', async () => {
    enableStream = true;
    const controllers: ReadableStreamDefaultController<Uint8Array>[] = [];
    const encoder = new TextEncoder();
    mockStream.mockImplementation((_path, { signal }, consume) =>
      consume(
        new ReadableStream({
          start(controller) {
            controllers.push(controller);
            signal.addEventListener('abort', () => controller.error(signal.reason), { once: true });
          },
        }),
      ),
    );
    const item = {
      id: 'live-1',
      type: 'ORDER_CREATED',
      title: 'Đơn hàng mới nhất',
      message: 'Đã tạo đơn',
      link: '/don-hang/1',
      isRead: false,
      createdAt: new Date().toISOString(),
    };
    mockApiGet.mockResolvedValue({ items: [], unreadCount: 0 });
    renderWithClient(<NotificationBell />);
    await waitFor(() => expect(controllers).toHaveLength(1));
    mockApiGet.mockResolvedValue({ items: [item], unreadCount: 1 });
    const frame = `id: 42\nevent: notification\ndata: ${JSON.stringify(item)}\n\n`;
    const transport = controllers[0]!;
    act(() => {
      transport.enqueue(encoder.encode('id: 41\nevent: checkpoint\ndata: null\n\n'));
      transport.enqueue(encoder.encode('event: availability\ndata: {"available":true}\n\n'));
      transport.enqueue(encoder.encode(frame.slice(0, 29)));
      transport.enqueue(encoder.encode(frame.slice(29)));
    });
    expect(await screen.findByText('Thông báo mới')).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: 'Thông báo (1 chưa đọc)' }),
    ).toBeInTheDocument();
    act(() => transport.close());
    await waitFor(
      () =>
        expect(mockStream).toHaveBeenLastCalledWith(
          '/notifications/stream',
          expect.objectContaining({ headers: { 'Last-Event-ID': '42' } }),
          expect.any(Function),
        ),
      { timeout: 2_500 },
    );
    const timers = vi.spyOn(window, 'setTimeout');
    try {
      act(() => {
        controllers[1]!.enqueue(
          encoder.encode('event: availability\ndata: {"available":true}\n\n'),
        );
        controllers[1]!.close();
      });
      await waitFor(() => expect(timers).toHaveBeenCalledWith(expect.any(Function), 2_000));
    } finally {
      timers.mockRestore();
    }
  });

  it('UC-15.1/AC2 polling sau 30 giây nếu chưa có luồng và đồng bộ đã đọc từ tab khác', async () => {
    vi.useFakeTimers();
    mockApiGet.mockResolvedValue({ items: [], unreadCount: 0 });
    renderWithClient(<NotificationBell />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(mockApiGet).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(mockApiGet).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
    const otherTab = openNotificationChannel(mockUser.id, false);
    expect(otherTab).toBeDefined();
    try {
      otherTab!.postMessage('read');
      await waitFor(() => expect(mockApiGet).toHaveBeenCalledTimes(3));
    } finally {
      otherTab?.close();
    }
  });

  it('UC-15.1/AC3, UC-15.1/AC5 đổi loại, phân trang, đánh dấu đã đọc và tắt một loại', async () => {
    enableRequest = true;
    const item = {
      id: 'row-1',
      type: 'REVIEW_APPROVED',
      title: 'Đã duyệt đánh giá',
      message: 'Đã kiểm duyệt',
      link: '/tai-khoan/danh-gia',
      isRead: false,
      createdAt: new Date().toISOString(),
    };
    mockRequest.mockImplementation(
      async (path: string, options?: { method?: string; body?: unknown }) => {
        if (path === '/notifications/preferences')
          return [{ type: 'REVIEW_APPROVED', enabled: true }];
        if (path === '/notifications/preferences/REVIEW_APPROVED')
          return { type: 'REVIEW_APPROVED', enabled: false };
        if (path.includes('/read') && options?.method === 'PATCH') return { ...item, isRead: true };
        return { items: [item], total: 21, unreadCount: 1, page: 1, pageSize: 20 };
      },
    );
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    try {
      const user = userEvent.setup();
      renderWithClient(<NotificationPage />);
      expect(await screen.findByRole('link', { name: item.title })).toHaveAttribute(
        'href',
        item.link,
      );
      await user.click(screen.getByRole('button', { name: 'Đánh giá được duyệt' }));
      await waitFor(() =>
        expect(mockRequest).toHaveBeenCalledWith(
          '/notifications?page=1&pageSize=20&type=REVIEW_APPROVED',
          expect.anything(),
        ),
      );
      await user.click(await screen.findByRole('button', { name: 'Trang sau' }));
      await waitFor(() =>
        expect(mockRequest).toHaveBeenCalledWith(
          '/notifications?page=2&pageSize=20&type=REVIEW_APPROVED',
          expect.anything(),
        ),
      );
      await user.click(
        await screen.findByRole('button', { name: `Đánh dấu đã đọc: ${item.title}` }),
      );
      expect(mockRequest).toHaveBeenCalledWith('/notifications/row-1/read', { method: 'PATCH' });
      await user.click(screen.getByText('Cài đặt thông báo trong ứng dụng'));
      const toggle = screen.getByRole('checkbox', { name: 'Đánh giá được duyệt' });
      await user.click(toggle);
      await waitFor(() => expect(toggle).not.toBeChecked());
      expect(mockRequest).toHaveBeenCalledWith('/notifications/preferences/REVIEW_APPROVED', {
        method: 'PATCH',
        body: { enabled: false },
      });
    } finally {
      scroll.mockRestore();
    }
  });

  it('BUG-090: NotificationBell isAdmin gặp 403 kích hoạt useAdminForbidden (tăng accessGenerations và đồng bộ màn admin)', async () => {
    expect(notificationKeys.userList('u-1')[0]).toBe('session');
    expect(notificationKeys.adminList('u-1').slice(0, 4)).toEqual([
      'session',
      'admin',
      'notifications',
      'u-1',
    ]);

    mockApiGet.mockRejectedValueOnce({
      status: 403,
      code: 'FORBIDDEN',
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
    });
    function AdminSiblingProbe() {
      const { forbidden } = useAdminForbidden('u-1', sessionEpoch);
      return <span data-testid="admin-forbidden-state">{forbidden ? 'revoked' : 'active'}</span>;
    }

    expect(adminAccessGeneration(queryClient, 'u-1')).toBe(0);
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <NotificationBell isAdmin />
          <AdminSiblingProbe />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(mockApiGet).toHaveBeenCalledTimes(1);
      expect(adminAccessGeneration(queryClient, 'u-1')).toBeGreaterThan(0);
      expect(screen.getByTestId('admin-forbidden-state')).toHaveTextContent('revoked');
    });
  });

  describe('notifications API error propagation & 403 regression', () => {
    it('isForbiddenError nhận diện đúng mã 403 từ ApiError, status, statusCode hoặc response', () => {
      expect(isForbiddenError({ status: 403 })).toBe(true);
      expect(isForbiddenError({ statusCode: 403 })).toBe(true);
      expect(isForbiddenError({ body: { statusCode: 403 } })).toBe(true);
      expect(isForbiddenError({ response: { status: 403 } })).toBe(true);
      expect(isForbiddenError({ status: 500 })).toBe(false);
      expect(isForbiddenError(new Error('fail'))).toBe(false);
    });

    it('getNotifications ném lỗi từ request được truyền vào thay vì nuốt lỗi', async () => {
      const customError = new Error('request failed');
      const mockRequest = vi.fn().mockRejectedValue(customError);

      await expect(getNotifications(false, undefined, { request: mockRequest })).rejects.toThrow(
        'request failed',
      );
      expect(mockRequest).toHaveBeenCalledWith('/notifications', { signal: undefined });
    });

    it('getNotifications ném lỗi 403 và kích hoạt onForbidden khi isAdmin=true', async () => {
      const forbiddenError = { status: 403, message: 'Forbidden' };
      const mockRequest = vi.fn().mockRejectedValue(forbiddenError);
      const onForbidden = vi.fn();

      await expect(
        getNotifications(true, undefined, { request: mockRequest, onForbidden }),
      ).rejects.toEqual(forbiddenError);
      expect(onForbidden).toHaveBeenCalledTimes(1);
    });

    it('markNotificationRead ném lỗi từ request và kích hoạt onForbidden khi 403', async () => {
      const forbiddenError = { statusCode: 403 };
      const mockRequest = vi.fn().mockRejectedValue(forbiddenError);
      const onForbidden = vi.fn();

      await expect(
        markNotificationRead('n-1', true, { request: mockRequest, onForbidden }),
      ).rejects.toEqual(forbiddenError);
      expect(onForbidden).toHaveBeenCalledTimes(1);
    });

    it('markAllNotificationsRead ném lỗi từ request và kích hoạt onForbidden khi 403', async () => {
      const forbiddenError = { body: { statusCode: 403 } };
      const mockRequest = vi.fn().mockRejectedValue(forbiddenError);
      const onForbidden = vi.fn();

      await expect(
        markAllNotificationsRead(true, { request: mockRequest, onForbidden }),
      ).rejects.toEqual(forbiddenError);
      expect(onForbidden).toHaveBeenCalledTimes(1);
    });
  });

  it('hiển thị trạng thái đang tải và báo lỗi kèm nút Thử lại khi API gặp sự cố', async () => {
    const user = userEvent.setup();
    let rejectFetch!: (reason?: unknown) => void;
    mockApiGet.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectFetch = reject;
        }),
    );

    renderWithClient(<NotificationBell />);
    const bellBtn = screen.getByRole('button', { name: /Thông báo \(0 chưa đọc\)/ });
    await user.click(bellBtn);
    expect(screen.getByText('Đang tải thông báo…')).toBeInTheDocument();

    mockApiGet.mockResolvedValueOnce({ items: [], unreadCount: 0 });
    rejectFetch({ statusCode: 500, message: 'Server error' });

    const retryBtn = await screen.findByRole('button', { name: 'Thử lại' });
    expect(screen.getByText('Không tải được thông báo.')).toBeInTheDocument();

    await user.click(retryBtn);
    expect(await screen.findByText('Bạn chưa có thông báo nào')).toBeInTheDocument();
  });
});
