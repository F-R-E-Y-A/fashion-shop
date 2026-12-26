import { readFileSync } from 'node:fs';
import path from 'node:path';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { StoreLayout } from './StoreLayout.js';

vi.mock('@/features/account', () => ({
  hasAdminRole: () => false,
  hasAdminPortalRole: () => false,
  useAuth: () => ({
    getSessionEpoch: () => 0,
    isAuthenticated: false,
    isLoading: false,
    logout: vi.fn(),
    user: null,
  }),
}));

vi.mock('@/features/cart', () => ({
  cartKeys: { all: ['cart'], current: () => ['cart', 'current'] },
  CartAddedToast: () => null,
  getCart: async () => ({ items: [], itemCount: 0 }),
}));

vi.mock('@/features/notifications', () => ({
  NotificationBell: () => null,
}));

vi.mock('@/features/products', () => ({
  CategoryMenu: () => <nav aria-label="Danh mục" />,
  SearchTrigger: () => <button type="button">Tìm kiếm</button>,
}));

vi.mock('@/features/settings', () => ({
  isExternalHttpUrl: (v: string) => /^https?:\/\//i.test(v.trim()),
  isSafeSettingUrl: () => true,
  usePublicShopSettings: () => ({
    shopName: 'FREYA Boutique',
    taxCode: '0312345678',
    hotline: '1900 6868',
    freeShipThreshold: '300000.00',
    homepage: {
      announcement: {
        enabled: true,
        text: 'Freeship đơn từ 300.000đ toàn quốc',
        linkUrl: '/tim-kiem',
      },
      hero: {
        title: 'Kiêu hãnh qua sự hiện diện.',
        subtitle: '',
        imageUrl: '/images/home/hero.webp',
        imageAlt: 'F.R.E.Y.A.',
        searchPlaceholder: '',
        ctaLabel: '',
        ctaUrl: '',
      },
      productBlocks: [],
      visibility: {
        showCategoryMarquee: true,
        showCategoryBento: true,
        showOccasionTiles: true,
        showAudienceDuo: true,
        showMaterialStory: true,
      },
    },
    updatedAt: null,
  }),
}));

function renderStore(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<StoreLayout />}>
            <Route index element={<h1>Trang chủ</h1>} />
            <Route path="tim-kiem" element={<h1>Tìm kiếm</h1>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('StoreLayout PH-03 announcement & footer shop info', () => {
  afterEach(() => {
    cleanup();
  });

  it('hiển thị thanh thông báo phía TRƯỚC header ở trang chủ để không bị header đè, kèm hotline và MST ở chân trang', () => {
    renderStore('/');

    const region = screen.getByRole('region', { name: 'Thông báo cửa hàng' });
    const header = screen.getByRole('banner');
    // Thanh thong bao phai dung TRUOC <header> trong DOM de khong bi margin-bottom am cua header de len.
    expect(region.compareDocumentPosition(header) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Freeship đơn từ 300.000đ toàn quốc' }),
    ).toHaveAttribute('href', '/tim-kiem');
    expect(screen.getByText('Hotline: 1900 6868')).toBeInTheDocument();
    expect(screen.getByText('MST: 0312345678')).toBeInTheDocument();
  });

  it('ẩn thanh thông báo đầu trang chủ trên các trang phụ như /tim-kiem', () => {
    renderStore('/tim-kiem');
    expect(screen.queryByRole('region', { name: 'Thông báo cửa hàng' })).not.toBeInTheDocument();
  });

  it('luôn giữ nút Đăng nhập hiển thị cùng Đăng ký trên header cả ở màn hình nhỏ <= 520px', () => {
    renderStore('/');
    expect(screen.getByRole('link', { name: 'Đăng nhập' })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: 'Đăng ký' })).toHaveAttribute('href', '/register');

    const css = readFileSync(path.resolve(process.cwd(), 'src/app/StoreLayout.module.css'), 'utf8');
    expect(css).not.toMatch(/\.loginLink\s*\{[^}]*display\s*:\s*none/s);
  });
});
