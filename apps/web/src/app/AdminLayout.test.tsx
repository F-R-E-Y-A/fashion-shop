import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { AdminLayout } from './AdminLayout.js';

const mockUserState = {
  user: { id: 'actor', email: 'admin@example.test', roles: ['ADMIN'] as string[] },
};

vi.mock('@/features/account', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/account')>()),
  useAuth: () => ({ user: mockUserState.user }),
}));
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    if (!this.open) return;
    this.removeAttribute('open');
    setTimeout(() => this.dispatchEvent(new Event('close')), 0);
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.documentElement.style.overflow = '';
  window.localStorage.removeItem('freya_admin_theme');
  mockUserState.user = { id: 'actor', email: 'admin@example.test', roles: ['ADMIN'] };
});
function media() {
  const listeners = new Set<() => void>();
  const query = {
    matches: true,
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  };
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => query),
  );
  return (small: boolean) =>
    act(() => {
      query.matches = small;
      listeners.forEach((fn) => fn());
    });
}
function mount(path = '/admin/users') {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
    },
  });
  return render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="admin" element={<AdminLayout />}>
              <Route index element={<h1>Tổng quan thật</h1>} />
              <Route path="categories" element={<h1>Danh sách danh mục</h1>} />
              <Route path="categories/:id" element={<h1>Chi tiết danh mục</h1>} />
              <Route path="users" element={<h1>Danh sách hiện có</h1>} />
              <Route path="products" element={<h1>Danh sách sản phẩm</h1>} />
              <Route path="products/:id" element={<h1>Chi tiết sản phẩm</h1>} />
              <Route path="looks" element={<h1>Danh sách bộ phối</h1>} />
              <Route path="size-charts" element={<h1>Bảng cỡ</h1>} />
              <Route path="promotions" element={<h1>Danh sách khuyến mãi</h1>} />
              <Route path="vouchers" element={<h1>Danh sách mã giảm giá</h1>} />
              <Route path="vouchers/:id" element={<h1>Chi tiết mã giảm giá</h1>} />
              <Route path="orders" element={<h1>Đơn hiện có</h1>} />
              <Route path="reports" element={<h1>Báo cáo bán hàng</h1>} />
              <Route path="reviews" element={<h1>Kiểm duyệt đánh giá</h1>} />
              <Route path="returns" element={<h1>Duyệt trả hàng</h1>} />
              <Route path="notifications" element={<h1>Hộp thông báo</h1>} />
              <Route path="cod-reconciliation" element={<h1>Đối soát thu hộ GHN</h1>} />
              <Route path="settings" element={<h1>Cài đặt cửa hàng</h1>} />
            </Route>
            <Route path="/" element={<h1>Cửa hàng hiện có</h1>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </StrictMode>,
  );
}

describe('UC-02.1/AC9 khung admin — Issue #59', () => {
  it('UC-15.1/AC3 hiển thị đúng vị trí trên trang thông báo quản trị', () => {
    media();
    mount('/admin/notifications');
    const breadcrumb = screen.getByRole('navigation', { name: 'Vị trí hiện tại' });
    expect(within(breadcrumb).getByText('Thông báo')).toHaveAttribute('aria-current', 'page');
  });

  it('UC-02.1/AC9 drawer trong StrictMode giữ mở, Tab vòng kín và Escape trả focus/khôi phục cuộn', async () => {
    media();
    document.documentElement.style.overflow = 'scroll';
    mount();
    const user = userEvent.setup();
    const opener = screen.getByRole('button', { name: 'Mở điều hướng quản trị' });
    await user.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Menu quản trị' });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(dialog).toHaveAttribute('open');
    const close = within(dialog).getByRole('button', { name: 'Đóng điều hướng' });
    const last = within(dialog).getByRole('link', { name: /Về cửa hàng/ });
    expect(close).toHaveFocus();
    expect(document.documentElement.style.overflow).toBe('hidden');
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
    expect(last).toHaveFocus();
    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(close).toHaveFocus();
    fireEvent(dialog, new Event('cancel', { bubbles: true, cancelable: true }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(opener).toHaveFocus();
    expect(document.documentElement.style.overflow).toBe('scroll');
  });
  it('UC-02.1/AC9 điều hướng trong drawer đóng hộp và giữ route hiện có', async () => {
    media();
    mount();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Mở điều hướng quản trị' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('link', { name: 'Đơn hàng' }));
    expect(await screen.findByRole('heading', { name: 'Đơn hiện có' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Đơn hàng' })).toHaveAttribute('aria-current', 'page');
    expect(document.documentElement.style.overflow).not.toBe('hidden');
  });
  it('UC-02.1/AC9 đổi sang desktop và tháo layout đều dọn khóa cuộn, không giữ drawer mồ côi', async () => {
    const resize = media();
    const view = mount();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Mở điều hướng quản trị' }));
    resize(false);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.documentElement.style.overflow).toBe('');
    resize(true);
    await user.click(screen.getByRole('button', { name: 'Mở điều hướng quản trị' }));
    view.unmount();
    expect(document.documentElement.style.overflow).toBe('');
  });
  it.each(['/admin/products', '/admin/products/catalog-id'])(
    'UC-04.2/AC9 route %s giữ menu Sản phẩm active và breadcrumb của shell',
    (path) => {
      media();
      mount(path);
      const nav = within(screen.getByRole('complementary')).getByRole('navigation');
      expect(within(nav).getByRole('link', { name: 'Sản phẩm' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      const breadcrumb = screen.getByRole('navigation', { name: 'Vị trí hiện tại' });
      expect(within(breadcrumb).getByText('Sản phẩm')).toHaveAttribute('aria-current', 'page');
    },
  );
  it.each(['/admin/categories', '/admin/categories/cat-id'])(
    'UC-04.1/AC6 route %s giữ menu Danh mục active và breadcrumb của shell',
    (path) => {
      media();
      mount(path);
      const nav = within(screen.getByRole('complementary')).getByRole('navigation');
      expect(within(nav).getByRole('link', { name: 'Danh mục' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      const breadcrumb = screen.getByRole('navigation', { name: 'Vị trí hiện tại' });
      expect(within(breadcrumb).getByText('Danh mục')).toHaveAttribute('aria-current', 'page');
    },
  );
  it.each(['/admin/vouchers', '/admin/vouchers/voucher-id'])(
    'UC-10.1/AC6 route %s giữ menu Mã giảm giá active và breadcrumb của shell',
    (path) => {
      media();
      mount(path);
      const nav = within(screen.getByRole('complementary')).getByRole('navigation');
      expect(within(nav).getByRole('link', { name: 'Mã giảm giá' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      const breadcrumb = screen.getByRole('navigation', { name: 'Vị trí hiện tại' });
      expect(within(breadcrumb).getByText('Mã giảm giá')).toHaveAttribute('aria-current', 'page');
    },
  );
  it.each([
    ['/admin/reports', 'Báo cáo', 'Báo cáo bán hàng'],
    ['/admin/looks', 'Bộ phối', 'Danh sách bộ phối'],
    ['/admin/size-charts', 'Bảng cỡ', 'Bảng cỡ'],
    ['/admin/reviews', 'Đánh giá', 'Kiểm duyệt đánh giá'],
    ['/admin/returns', 'Trả hàng', 'Duyệt trả hàng'],
    ['/admin/cod-reconciliation', 'Đối soát COD', 'Đối soát thu hộ GHN'],
    ['/admin/settings', 'Cài đặt', 'Cài đặt cửa hàng'],
  ])('UC-02.1/AC9 tích hợp %s giữ route, menu active và breadcrumb', (path, label, heading) => {
    media();
    mount(path);
    expect(screen.getByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
    const nav = within(screen.getByRole('complementary')).getByRole('navigation');
    expect(within(nav).getByRole('link', { name: label })).toHaveAttribute('aria-current', 'page');
    const breadcrumb = screen.getByRole('navigation', { name: 'Vị trí hiện tại' });
    expect(within(breadcrumb).getByText(label)).toHaveAttribute('aria-current', 'page');
  });
  it('UC-02.1/AC9 chỉ có menu đã hoạt động và tài khoản từ phiên, không thêm chức năng mẫu', () => {
    media();
    mount();
    const nav = within(screen.getByRole('complementary')).getByRole('navigation');
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual([
      '/admin',
      '/admin/reports',
      '/admin/inventory',
      '/admin/categories',
      '/admin/products',
      '/admin/looks',
      '/admin/size-charts',
      '/admin/promotions',
      '/admin/vouchers',
      '/admin/users',
      '/admin/orders',
      '/admin/reviews',
      '/admin/returns',
      '/admin/refunds',
      '/admin/cod-reconciliation',
      '/admin/audit-logs',
      '/admin/security',
      '/admin/settings',
    ]);
    expect(screen.getByText('admin@example.test')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Cửa hàng/ })).toHaveAttribute('href', '/');
  });
  it('PH-03 #198, ADR-224: vai STAFF ẩn các mục chỉ dành cho ADMIN (người dùng, mã giảm giá, trả hàng, hoàn tiền, nhật ký, bảo mật 2FA)', () => {
    media();
    mockUserState.user = { id: 'staff-1', email: 'staff@example.test', roles: ['STAFF'] };
    mount('/admin/orders');
    const nav = within(screen.getByRole('complementary')).getByRole('navigation');
    const hrefs = within(nav)
      .getAllByRole('link')
      .map((link) => link.getAttribute('href'));
    expect(hrefs).toContain('/admin/orders');
    expect(hrefs).toContain('/admin/products');
    expect(hrefs).toContain('/admin/promotions');
    expect(hrefs).not.toContain('/admin/vouchers');
    expect(hrefs).not.toContain('/admin/users');
    expect(hrefs).not.toContain('/admin/returns');
    expect(hrefs).not.toContain('/admin/refunds');
    expect(hrefs).not.toContain('/admin/settings');
    expect(hrefs).not.toContain('/admin/audit-logs');
    expect(hrefs).not.toContain('/admin/security');
    expect(screen.getByText('Nhân viên')).toBeInTheDocument();
  });
  it('hiển thị chuông thông báo quản trị viên trên topbar', async () => {
    media();
    mount();
    expect(await screen.findByRole('button', { name: /Thông báo/ })).toBeInTheDocument();
  });
  it('chuyển đổi giao diện quản trị dịu mắt và lưu lựa chọn vào localStorage', async () => {
    media();
    const { container } = mount();
    const user = userEvent.setup();
    const toggle = screen.getByRole('button', { name: 'Chuyển sang giao diện quản trị dịu mắt' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(container.firstChild).toHaveAttribute('data-theme', 'default');
    await user.click(toggle);
    expect(container.firstChild).toHaveAttribute('data-theme', 'soft');
    expect(window.localStorage.getItem('freya_admin_theme')).toBe('soft');
    expect(
      screen.getByRole('button', { name: 'Chuyển sang giao diện quản trị mặc định' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });
  it('tự cuộn mục menu đang chọn vào vùng nhìn thấy trong thanh bên quản trị', () => {
    media();
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    const scrollIntoView = vi.fn();
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    try {
      mount('/admin/settings');
      const nav = within(screen.getByRole('complementary')).getByRole('navigation');
      const activeLink = within(nav).getByRole('link', { name: 'Cài đặt' });
      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
      expect(scrollIntoView.mock.instances).toContain(activeLink);
    } finally {
      HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
    }
  });
});
