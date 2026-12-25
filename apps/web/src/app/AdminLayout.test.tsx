import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { AdminLayout } from './AdminLayout.js';
import { ADMIN_NAV_GROUPS_KEY } from './AdminNavigation.js';
import { AppRoutes } from './routes.js';

const mockLogout = vi.fn<() => Promise<void>>();
const mockUserState = {
  user: { id: 'actor', email: 'admin@example.test', roles: ['ADMIN'] as string[] },
};

vi.mock('@/features/account', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/account')>()),
  RequireAdmin: () => <Outlet />,
  useAuth: () => ({
    isAuthenticated: true,
    isLoading: false,
    user: mockUserState.user,
    logout: mockLogout,
  }),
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
  window.localStorage.removeItem(ADMIN_NAV_GROUPS_KEY);
  mockLogout.mockReset();
  mockLogout.mockResolvedValue(undefined);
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
              <Route path="products/new" element={<h1>Tạo sản phẩm mới</h1>} />
              <Route path="products/:id" element={<h1>Chi tiết sản phẩm</h1>} />
              <Route path="looks" element={<h1>Danh sách bộ phối</h1>} />
              <Route path="size-charts" element={<h1>Bảng cỡ</h1>} />
              <Route path="size-charts/:id" element={<h1>Chi tiết bảng cỡ</h1>} />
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
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /Bán hàng & Hậu mãi/ }));
    await user.click(within(dialog).getByRole('link', { name: 'Đơn hàng' }));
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
  it.each([
    ['/admin/products', false],
    ['/admin/products/catalog-id', true],
  ])('UC-04.2/AC9 route %s giữ menu Sản phẩm active và breadcrumb của shell', (path, isDetail) => {
    media();
    mount(path);
    const nav = within(screen.getByRole('complementary')).getByRole('navigation');
    expect(within(nav).getByRole('link', { name: 'Sản phẩm' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    const breadcrumb = screen.getByRole('navigation', { name: 'Vị trí hiện tại' });
    if (isDetail) {
      expect(within(breadcrumb).getByRole('link', { name: 'Sản phẩm' })).toHaveAttribute(
        'href',
        '/admin/products',
      );
      expect(within(breadcrumb).getByText('Chi tiết')).toHaveAttribute('aria-current', 'page');
    } else {
      expect(within(breadcrumb).getByText('Sản phẩm')).toHaveAttribute('aria-current', 'page');
    }
  });
  it.each([
    ['/admin/categories', false],
    ['/admin/categories/cat-id', true],
  ])('UC-04.1/AC6 route %s giữ menu Danh mục active và breadcrumb của shell', (path, isDetail) => {
    media();
    mount(path);
    const nav = within(screen.getByRole('complementary')).getByRole('navigation');
    expect(within(nav).getByRole('link', { name: 'Danh mục' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    const breadcrumb = screen.getByRole('navigation', { name: 'Vị trí hiện tại' });
    if (isDetail) {
      expect(within(breadcrumb).getByRole('link', { name: 'Danh mục' })).toHaveAttribute(
        'href',
        '/admin/categories',
      );
      expect(within(breadcrumb).getByText('Chi tiết')).toHaveAttribute('aria-current', 'page');
    } else {
      expect(within(breadcrumb).getByText('Danh mục')).toHaveAttribute('aria-current', 'page');
    }
  });
  it.each([
    ['/admin/vouchers', false],
    ['/admin/vouchers/voucher-id', true],
  ])(
    'UC-10.1/AC6 route %s giữ menu Mã giảm giá active và breadcrumb của shell',
    (path, isDetail) => {
      media();
      mount(path);
      const nav = within(screen.getByRole('complementary')).getByRole('navigation');
      expect(within(nav).getByRole('link', { name: 'Mã giảm giá' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      const breadcrumb = screen.getByRole('navigation', { name: 'Vị trí hiện tại' });
      if (isDetail) {
        expect(within(breadcrumb).getByRole('link', { name: 'Mã giảm giá' })).toHaveAttribute(
          'href',
          '/admin/vouchers',
        );
        expect(within(breadcrumb).getByText('Chi tiết')).toHaveAttribute('aria-current', 'page');
      } else {
        expect(within(breadcrumb).getByText('Mã giảm giá')).toHaveAttribute('aria-current', 'page');
      }
    },
  );
  it('đồng bộ document.title theo tuyến quản trị, nhận đúng /admin/size-charts/*, /new và khôi phục khi rời trang', () => {
    media();
    const view1 = mount('/admin/settings');
    expect(document.title).toBe('Cài đặt · F.R.E.Y.A.');
    view1.unmount();
    expect(document.title).toBe('F.R.E.Y.A.');

    const view2 = mount('/admin/products/new');
    expect(document.title).toBe('Tạo mới · Sản phẩm · F.R.E.Y.A.');
    const breadcrumbNew = screen.getByRole('navigation', { name: 'Vị trí hiện tại' });
    expect(within(breadcrumbNew).getByRole('link', { name: 'Sản phẩm' })).toHaveAttribute(
      'href',
      '/admin/products',
    );
    expect(within(breadcrumbNew).getByText('Tạo mới')).toHaveAttribute('aria-current', 'page');
    view2.unmount();

    const view3 = mount('/admin/size-charts/chart-1');
    expect(document.title).toBe('Chi tiết · Bảng cỡ · F.R.E.Y.A.');
    const breadcrumbChart = screen.getByRole('navigation', { name: 'Vị trí hiện tại' });
    expect(within(breadcrumbChart).getByRole('link', { name: 'Bảng cỡ' })).toHaveAttribute(
      'href',
      '/admin/size-charts',
    );
    expect(within(breadcrumbChart).getByText('Chi tiết')).toHaveAttribute('aria-current', 'page');
    view3.unmount();
    expect(document.title).toBe('F.R.E.Y.A.');
  });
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
  it('UC-02.1/AC9 gom đủ 5 nhóm với 18 menu đã hoạt động và tài khoản từ phiên, không thêm chức năng mẫu', async () => {
    media();
    mount();
    const user = userEvent.setup();
    const nav = within(screen.getByRole('complementary')).getByRole('navigation');
    // Mặc định khi ở /admin/users: không lặp tiêu đề <p>Tổng quan</p>, không hiện số đếm mục tĩnh,
    // và tự mở Hệ thống trong khi 3 nhóm còn lại đóng gọn.
    expect(within(nav).queryByText('Tổng quan', { selector: 'p' })).not.toBeInTheDocument();
    expect(screen.getByText('Quản trị cửa hàng')).toBeInTheDocument();
    const systemBtn = within(nav).getByRole('button', { name: 'Hệ thống' });
    expect(systemBtn).toHaveAttribute('aria-expanded', 'true');
    for (const groupName of ['Bán hàng & Hậu mãi', 'Sản phẩm & Kho', 'Tiếp thị']) {
      const btn = within(nav).getByRole('button', { name: groupName });
      expect(btn).toHaveAttribute('aria-expanded', 'false');
      await user.click(btn);
    }
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual([
      '/admin',
      '/admin/reports',
      '/admin/orders',
      '/admin/returns',
      '/admin/refunds',
      '/admin/cod-reconciliation',
      '/admin/reviews',
      '/admin/products',
      '/admin/categories',
      '/admin/inventory',
      '/admin/size-charts',
      '/admin/looks',
      '/admin/promotions',
      '/admin/vouchers',
      '/admin/users',
      '/admin/audit-logs',
      '/admin/security',
      '/admin/settings',
    ]);
    expect(screen.getByText('admin@example.test')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Cửa hàng/ })).toHaveAttribute('href', '/');
  });
  it('PH-03 #198, ADR-224: vai STAFF ẩn hoàn toàn nhóm Hệ thống và các mục chỉ dành cho ADMIN', async () => {
    media();
    mockUserState.user = { id: 'staff-1', email: 'staff@example.test', roles: ['STAFF'] };
    mount('/admin/orders');
    const user = userEvent.setup();
    const nav = within(screen.getByRole('complementary')).getByRole('navigation');
    expect(within(nav).queryByRole('button', { name: /Hệ thống/ })).not.toBeInTheDocument();
    await user.click(within(nav).getByRole('button', { name: /Sản phẩm & Kho/ }));
    await user.click(within(nav).getByRole('button', { name: /Tiếp thị/ }));
    const hrefs = within(nav)
      .getAllByRole('link')
      .map((link) => link.getAttribute('href'));
    expect(hrefs).toEqual([
      '/admin',
      '/admin/reports',
      '/admin/orders',
      '/admin/reviews',
      '/admin/products',
      '/admin/categories',
      '/admin/inventory',
      '/admin/size-charts',
      '/admin/promotions',
    ]);
    expect(hrefs).not.toContain('/admin/vouchers');
    expect(hrefs).not.toContain('/admin/looks');
    expect(hrefs).not.toContain('/admin/users');
    expect(hrefs).not.toContain('/admin/returns');
    expect(hrefs).not.toContain('/admin/refunds');
    expect(hrefs).not.toContain('/admin/cod-reconciliation');
    expect(hrefs).not.toContain('/admin/settings');
    expect(hrefs).not.toContain('/admin/audit-logs');
    expect(hrefs).not.toContain('/admin/security');
    expect(screen.getByText('Nhân viên')).toBeInTheDocument();
  });
  it('mở tự do nhiều nhóm cùng lúc, lưu trạng thái vào localStorage và khôi phục khi tải lại', async () => {
    media();
    const firstMount = mount('/admin/reports');
    const user = userEvent.setup();
    const nav = within(screen.getByRole('complementary')).getByRole('navigation');
    const salesBtn = within(nav).getByRole('button', { name: /Bán hàng & Hậu mãi/ });
    const catalogBtn = within(nav).getByRole('button', { name: /Sản phẩm & Kho/ });
    const marketingBtn = within(nav).getByRole('button', { name: /Tiếp thị/ });
    // Ở trang thuộc nhóm ghim Tổng quan: mặc định mở sẵn Bán hàng & Hậu mãi.
    expect(salesBtn).toHaveAttribute('aria-expanded', 'true');
    expect(catalogBtn).toHaveAttribute('aria-expanded', 'false');
    // Mở thêm Sản phẩm & Kho và Tiếp thị không làm đóng Bán hàng & Hậu mãi.
    await user.click(catalogBtn);
    await user.click(marketingBtn);
    expect(salesBtn).toHaveAttribute('aria-expanded', 'true');
    expect(catalogBtn).toHaveAttribute('aria-expanded', 'true');
    expect(marketingBtn).toHaveAttribute('aria-expanded', 'true');
    expect(JSON.parse(window.localStorage.getItem(ADMIN_NAV_GROUPS_KEY) ?? '[]')).toEqual([
      'catalog',
      'marketing',
      'sales',
    ]);
    firstMount.unmount();

    // Tải lại trang khôi phục đúng các nhóm đã mở.
    mount('/admin/reports');
    const navAfter = within(screen.getByRole('complementary')).getByRole('navigation');
    expect(within(navAfter).getByRole('button', { name: /Bán hàng & Hậu mãi/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(within(navAfter).getByRole('button', { name: /Sản phẩm & Kho/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(within(navAfter).getByRole('button', { name: /Tiếp thị/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });
  it('thu gọn nhóm chứa trang hiện tại vẫn giữ dấu nhận diện active và mở thẳng đường dẫn sẽ tự bung nhóm', async () => {
    media();
    window.localStorage.setItem(ADMIN_NAV_GROUPS_KEY, JSON.stringify(['sales']));
    mount('/admin/settings');
    const user = userEvent.setup();
    const nav = within(screen.getByRole('complementary')).getByRole('navigation');
    // Dù localStorage chỉ lưu sales, vào thẳng /admin/settings vẫn tự bung nhóm Hệ thống.
    const systemBtn = within(nav).getByRole('button', { name: /Hệ thống/ });
    expect(systemBtn).toHaveAttribute('aria-expanded', 'true');
    expect(systemBtn).toHaveAttribute('data-has-active', 'true');
    expect(within(nav).getByRole('link', { name: 'Cài đặt' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    // Người dùng chủ động thu gọn nhóm đang đứng: ẩn link con, không hiện chấm tròn hay số đếm, vẫn giữ data-has-active.
    await user.click(systemBtn);
    expect(systemBtn).toHaveAttribute('aria-expanded', 'false');
    expect(systemBtn).toHaveAttribute('data-has-active', 'true');
    expect(systemBtn.textContent?.trim()).toBe('Hệ thống');
    expect(systemBtn.querySelector('[class*="navGroupDot"]')).toBeNull();
    expect(within(nav).queryByRole('link', { name: 'Cài đặt' })).not.toBeInTheDocument();
  });
  it('sidebar và drawer có nút Đăng xuất hoạt động an toàn kể cả khi logout lỗi mạng, đồng bộ logo drawer', async () => {
    media();
    mockLogout.mockRejectedValueOnce(new Error('network error'));
    mount('/admin/settings');
    const user = userEvent.setup();

    const sidebar = screen.getByRole('complementary');
    const logoutBtn = within(sidebar).getByRole('button', { name: 'Đăng xuất' });
    await user.click(logoutBtn);
    expect(mockLogout).toHaveBeenCalledTimes(1);

    mockLogout.mockResolvedValueOnce(undefined);
    await user.click(screen.getByRole('button', { name: 'Mở điều hướng quản trị' }));
    const dialog = screen.getByRole('dialog', { name: 'Menu quản trị' });
    expect(dialog.querySelector('svg image')).toHaveAttribute(
      'href',
      '/images/brand/freya/web/symbol-ivory-256.webp',
    );
    const drawerLogout = within(dialog).getByRole('button', { name: 'Đăng xuất' });
    await user.click(drawerLogout);
    expect(mockLogout).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(document.documentElement.style.overflow).toBe('');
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
    expect(container.querySelector('aside svg image')).toHaveAttribute(
      'href',
      '/images/brand/freya/web/symbol-ivory-256.webp',
    );
    await user.click(toggle);
    expect(container.firstChild).toHaveAttribute('data-theme', 'soft');
    expect(container.querySelector('aside svg image')).toHaveAttribute(
      'href',
      '/images/brand/freya/web/symbol-espresso-256.webp',
    );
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

  it('đường dẫn /admin/* không tồn tại hiển thị trang 404 quản trị, breadcrumb và tiêu đề phù hợp', async () => {
    media();
    const scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    try {
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={client}>
          <MemoryRouter initialEntries={['/admin/duong-dan-khong-ton-tai']}>
            <AppRoutes />
          </MemoryRouter>
        </QueryClientProvider>,
      );

      expect(
        await screen.findByRole('heading', { level: 1, name: 'Không tìm thấy trang quản trị' }),
      ).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Về tổng quan' })).toHaveAttribute('href', '/admin');
      expect(screen.getByRole('navigation', { name: 'Vị trí hiện tại' })).toHaveTextContent(
        'Quản trị/Không tìm thấy trang',
      );
      expect(document.title).toBe('Không tìm thấy trang · F.R.E.Y.A.');
    } finally {
      scrollToSpy.mockRestore();
    }
  });
});
