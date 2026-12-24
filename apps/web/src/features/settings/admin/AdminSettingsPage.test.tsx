import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/core';

import { type AdminShopSettings, DEFAULT_HOMEPAGE_CMS } from '../settings.types.js';
import { AdminSettingsPage } from './AdminSettingsPage.js';

const mockRequest = vi.fn();
/** Bon dip dang bat cua seed (ADR-216); `create-options` di rieng de khong an mockResolvedValueOnce cua /admin/settings. */
const MOCK_OCCASIONS = [
  { code: 'CONG_SO', name: 'Công sở' },
  { code: 'HANG_NGAY', name: 'Hằng ngày' },
  { code: 'THE_THAO', name: 'Thể thao' },
  { code: 'DU_LICH', name: 'Du lịch' },
];
const mockOccasionState: { fail: boolean } = { fail: false };
function mockAuthenticatedRequest(path: string, options?: unknown) {
  if (path === '/admin/products/create-options') {
    return mockOccasionState.fail
      ? Promise.reject(new Error('offline'))
      : Promise.resolve({ brands: [], colors: [], sizes: [], occasions: MOCK_OCCASIONS });
  }
  return mockRequest(path, options);
}
vi.mock('@/features/account', () => ({
  useAuth: () => ({
    user: { id: 'admin-1', email: 'admin@example.test', roles: ['ADMIN'] },
    authenticatedRequest: mockAuthenticatedRequest,
    getSessionEpoch: () => 1,
  }),
  useAdminForbidden: () => ({
    forbidden: false,
    guardQuery: <T,>(fn: () => Promise<T>) => fn(),
    markForbidden: vi.fn(),
  }),
  AdminForbidden: () => <div>Không có quyền</div>,
  adminAccessGeneration: () => 1,
  SessionChangedError: class SessionChangedError extends Error {},
  shouldRetryAdminQuery: () => false,
}));

function sampleSettings(overrides: Partial<AdminShopSettings> = {}): AdminShopSettings {
  return {
    shopName: 'F.R.E.Y.A.',
    taxCode: '0312345678',
    hotline: '1900 6868',
    freeShipThreshold: '500000.00',
    memberFreeShipThreshold: '350000.00',
    lowStockThreshold: 5,
    homepage: DEFAULT_HOMEPAGE_CMS,
    updatedAt: '2026-12-03T10:00:00.000Z',
    ...overrides,
  };
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AdminSettingsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  mockRequest.mockReset();
  mockOccasionState.fail = false;
  vi.unstubAllGlobals();
});

function stubUploadConfig() {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(JSON.stringify({ enabled: false, maxBytes: 5242880, formats: ['jpg'] }), {
          status: 200,
        }),
    ),
  );
}

function sentPatchBody() {
  const call = mockRequest.mock.calls.find(
    ([path, opts]) => path === '/admin/settings' && opts?.method === 'PATCH',
  );
  return call?.[1]?.body;
}

describe('AdminSettingsPage (PH-03)', () => {
  it('hiển thị đầy đủ thông tin shop, ngưỡng freeship, ngưỡng tồn thấp và CMS trang chủ từ API', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ enabled: false, maxBytes: 5242880, formats: ['jpg'] }), {
            status: 200,
          }),
      ),
    );
    mockRequest.mockResolvedValueOnce(sampleSettings());

    renderPage();

    expect(await screen.findByLabelText(/Tên cửa hàng/i)).toHaveValue('F.R.E.Y.A.');
    expect(
      screen.getByRole('heading', { level: 1, name: /Cài đặt cửa hàng/i }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Mã số thuế/i)).toHaveValue('0312345678');
    expect(screen.getByLabelText(/Hotline/i)).toHaveValue('1900 6868');
    expect(screen.getByLabelText(/^Ngưỡng miễn phí vận chuyển \(VNĐ\)/i)).toHaveValue(500000);
    expect(screen.getByLabelText(/Ngưỡng miễn phí vận chuyển cho thành viên/i)).toHaveValue(350000);
    expect(screen.getByLabelText(/Ngưỡng cảnh báo tồn thấp/i)).toHaveValue(5);
    expect(screen.getByLabelText(/Tiêu đề banner chính/i)).toHaveValue(
      'Kiêu hãnh qua sự hiện diện.',
    );
    expect(screen.getByDisplayValue('Hàng mới về')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Nổi bật')).toBeInTheDocument();
  });

  it('PH-03/AC1 & AC2: gửi PATCH /admin/settings khi admin sửa ngưỡng freeship, tồn thấp và CMS trang chủ', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ enabled: false, maxBytes: 5242880, formats: ['jpg'] }), {
            status: 200,
          }),
      ),
    );
    const initial = sampleSettings();
    const updated = sampleSettings({
      shopName: 'FREYA Flagship',
      freeShipThreshold: '300000.00',
      lowStockThreshold: 12,
      updatedAt: '2026-12-03T10:05:00.000Z',
    });
    mockRequest.mockResolvedValueOnce(initial).mockResolvedValueOnce(updated);

    const user = userEvent.setup();
    renderPage();

    const shopInput = await screen.findByLabelText(/Tên cửa hàng/i);
    await user.clear(shopInput);
    await user.type(shopInput, 'FREYA Flagship');

    const freeShipInput = screen.getByLabelText(/^Ngưỡng miễn phí vận chuyển \(VNĐ\)/i);
    await user.clear(freeShipInput);
    await user.type(freeShipInput, '300000');

    const memberInput = screen.getByLabelText(/Ngưỡng miễn phí vận chuyển cho thành viên/i);
    await user.clear(memberInput);
    await user.type(memberInput, '250000');

    const lowStockInput = screen.getByLabelText(/Ngưỡng cảnh báo tồn thấp/i);
    await user.clear(lowStockInput);
    await user.type(lowStockInput, '12');

    const heroTitle = screen.getByLabelText(/Tiêu đề banner chính/i);
    await user.clear(heroTitle);
    await user.type(heroTitle, 'Bộ sưu tập Thu Đông');

    await user.click(screen.getByRole('button', { name: 'Lưu cài đặt' }));

    await waitFor(() => {
      expect(mockRequest).toHaveBeenCalledWith(
        '/admin/settings',
        expect.objectContaining({ method: 'PATCH' }),
      );
    });

    const patchCall = mockRequest.mock.calls.find(
      ([path, opts]) => path === '/admin/settings' && opts?.method === 'PATCH',
    );
    const sentBody = patchCall?.[1]?.body;
    expect(sentBody).toMatchObject({
      shopName: 'FREYA Flagship',
      freeShipThreshold: 300000,
      memberFreeShipThreshold: 250000,
      lowStockThreshold: 12,
      expectedUpdatedAt: '2026-12-03T10:00:00.000Z',
      homepage: expect.objectContaining({
        hero: expect.objectContaining({ title: 'Bộ sưu tập Thu Đông' }),
      }),
    });
    expect(await screen.findByRole('status')).toHaveTextContent(/Đã lưu cài đặt/i);
  });

  it('chặn lưu trên client khi URL banner không an toàn (javascript:)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ enabled: false, maxBytes: 5242880, formats: ['jpg'] }), {
            status: 200,
          }),
      ),
    );
    mockRequest.mockResolvedValueOnce(sampleSettings());

    const user = userEvent.setup();
    renderPage();

    const imgInput = await screen.findByLabelText(/Đường dẫn ảnh banner/i);
    fireEvent.change(imgInput, { target: { value: 'javascript:alert(1)' } });
    await user.click(screen.getByRole('button', { name: 'Lưu cài đặt' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/URL/i);
    expect(mockRequest).toHaveBeenCalledTimes(1);
  });

  it('báo xung đột 409 rõ ràng khi phiên khác đã cập nhật cài đặt trước', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ enabled: false, maxBytes: 5242880, formats: ['jpg'] }), {
            status: 200,
          }),
      ),
    );
    mockRequest.mockResolvedValueOnce(sampleSettings()).mockRejectedValueOnce(
      new ApiError({
        statusCode: 409,
        code: 'SETTINGS_CONFLICT',
        message: 'Cài đặt vừa được cập nhật ở nơi khác.',
        path: '/api/admin/settings',
        timestamp: '2026-12-03T10:00:00.000Z',
      }),
    );

    const user = userEvent.setup();
    renderPage();

    const hotlineInput = await screen.findByLabelText(/Hotline/i);
    await user.type(hotlineInput, '9');
    await user.click(screen.getByRole('button', { name: 'Lưu cài đặt' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/cập nhật ở nơi khác/i);
  });

  it('chặn lưu khi ô ngưỡng freeship để trống (không tự biến thành 0)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ enabled: false, maxBytes: 5242880, formats: ['jpg'] }), {
            status: 200,
          }),
      ),
    );
    mockRequest.mockResolvedValueOnce(sampleSettings());

    const user = userEvent.setup();
    renderPage();

    const freeShipInput = await screen.findByLabelText(/^Ngưỡng miễn phí vận chuyển \(VNĐ\)/i);
    await user.clear(freeShipInput);
    await user.click(screen.getByRole('button', { name: 'Lưu cài đặt' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Ngưỡng miễn phí vận chuyển không được để trống/i,
    );
    expect(mockRequest).toHaveBeenCalledTimes(1);
  });

  it('ADR-238: chặn lưu khi ngưỡng freeship thành viên cao hơn ngưỡng chung', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ enabled: false, maxBytes: 5242880, formats: ['jpg'] }), {
            status: 200,
          }),
      ),
    );
    mockRequest.mockResolvedValueOnce(sampleSettings());

    const user = userEvent.setup();
    renderPage();

    const memberInput = await screen.findByLabelText(/Ngưỡng miễn phí vận chuyển cho thành viên/i);
    await user.clear(memberInput);
    await user.type(memberInput, '600000');
    await user.click(screen.getByRole('button', { name: 'Lưu cài đặt' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Ngưỡng cho thành viên không được cao hơn ngưỡng miễn phí vận chuyển chung/i,
    );
    expect(mockRequest).toHaveBeenCalledTimes(1);
  });

  it('chặn lưu khi khối sản phẩm nguồn search có từ khóa ngắn hơn 2 ký tự', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ enabled: false, maxBytes: 5242880, formats: ['jpg'] }), {
            status: 200,
          }),
      ),
    );
    mockRequest.mockResolvedValueOnce(
      sampleSettings({
        homepage: {
          ...DEFAULT_HOMEPAGE_CMS,
          productBlocks: [
            {
              id: 'search-block',
              eyebrow: 'Tìm',
              title: 'Khối tìm kiếm',
              source: 'search',
              query: 'polo',
              limit: 8,
              linkLabel: 'Xem',
              linkUrl: '/tim-kiem',
              enabled: true,
            },
          ],
        },
      }),
    );

    const user = userEvent.setup();
    renderPage();

    const queryInput = await screen.findByLabelText(/Từ khóa tìm kiếm/i);
    await user.clear(queryInput);
    await user.type(queryInput, 'M');
    await user.click(screen.getByRole('button', { name: 'Lưu cài đặt' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/ít nhất 2 ký tự/i);
    expect(mockRequest).toHaveBeenCalledTimes(1);
  });

  it('giữ nguyên expectedUpdatedAt từ thời điểm tạo bản nháp dù query nền cập nhật mốc mới', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ enabled: false, maxBytes: 5242880, formats: ['jpg'] }), {
            status: 200,
          }),
      ),
    );
    const v1 = sampleSettings({ updatedAt: '2026-12-03T10:00:00.000Z' });
    const v2 = sampleSettings({ updatedAt: '2026-12-03T10:09:00.000Z' });
    mockRequest.mockResolvedValueOnce(v1).mockResolvedValueOnce(v2);

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <AdminSettingsPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const hotlineInput = await screen.findByLabelText(/Hotline/i);
    await user.type(hotlineInput, '9');

    // Mo phong query nen tai lai ban moi v2 trong luc admin dang giu ban nhap tu v1
    client.setQueryData(['session', 'admin', 'settings', 'admin-1'], v2);

    await user.click(screen.getByRole('button', { name: 'Lưu cài đặt' }));

    await waitFor(() => {
      const patchCall = mockRequest.mock.calls.find(
        ([path, opts]) => path === '/admin/settings' && opts?.method === 'PATCH',
      );
      expect(patchCall?.[1]?.body?.expectedUpdatedAt).toBe('2026-12-03T10:00:00.000Z');
    });
  });

  it('hiện trạng thái lỗi và nút Thử lại khi tải cài đặt thất bại', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ enabled: false, maxBytes: 5242880, formats: ['jpg'] }), {
            status: 200,
          }),
      ),
    );
    mockRequest.mockRejectedValueOnce(
      new ApiError({
        statusCode: 500,
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Lỗi máy chủ',
        path: '/api/admin/settings',
        timestamp: '2026-12-03T10:00:00.000Z',
      }),
    );

    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent(/Không tải được cài đặt/i);
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
  });
});

describe('ADR-218 cấu hình trang chủ v2 trong trang cài đặt', () => {
  const v2Homepage = {
    ...DEFAULT_HOMEPAGE_CMS,
    hero: { ...DEFAULT_HOMEPAGE_CMS.hero, imageUrl: 'https://cdn.test/hero.jpg' },
    visibility: {
      showOccasionTiles: true,
      showLooks: true,
      showCategoryTiles: false,
      showAudienceLinks: true,
      showCategoryBento: false,
      showAudienceDuo: true,
      showCategoryMarquee: false,
      showMaterialStory: false,
    },
    occasionTiles: [
      { id: 'cong-so', occasionCode: 'CONG_SO', label: '', imageUrl: '' },
      { id: 'the-thao', occasionCode: 'THE_THAO', label: 'Vận động', imageUrl: '/images/a.jpg' },
    ],
  };

  it('bốn công tắc mới thay khoá cũ; lưu chỉ gửi bốn khoá v2 và danh sách ô dịp đã sắp', async () => {
    stubUploadConfig();
    mockRequest
      .mockResolvedValueOnce(sampleSettings({ homepage: v2Homepage }))
      .mockResolvedValueOnce(sampleSettings({ homepage: v2Homepage }));
    const user = userEvent.setup();
    renderPage();

    const looksToggle = await screen.findByRole('checkbox', { name: 'Khối Phối đồ (bộ phối)' });
    expect(screen.getByRole('checkbox', { name: 'Ô dịp mặc dưới banner' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Ô danh mục' })).not.toBeChecked();
    expect(
      screen.getByRole('checkbox', { name: 'Liên kết Đồ nữ / Đồ nam trong khối danh mục' }),
    ).toBeChecked();
    for (const legacy of [
      'Dải danh mục chạy ngang',
      'Lưới 3 danh mục chính',
      'Khối Cho nàng & Cho chàng',
      'Câu chuyện chất liệu',
    ]) {
      expect(screen.queryByText(legacy)).not.toBeInTheDocument();
    }

    await user.click(looksToggle);
    await user.click(screen.getByRole('checkbox', { name: 'Ô danh mục' }));
    // Doi thu tu: o The thao len dau, roi them o moi (dip dau tien chua dung: Hang ngay).
    await user.click(screen.getByRole('button', { name: 'Đưa ô Vận động lên trên' }));
    await user.click(screen.getByRole('button', { name: '+ Thêm ô dịp' }));
    const labels = screen.getAllByLabelText(/^Nhãn trên ô/);
    expect(labels).toHaveLength(3);
    await user.type(labels[1]!, '  Đi làm ');
    await user.click(screen.getByRole('button', { name: 'Lưu cài đặt' }));

    await waitFor(() => expect(sentPatchBody()).toBeDefined());
    const body = sentPatchBody();
    expect(body.homepage.visibility).toEqual({
      showOccasionTiles: true,
      showLooks: false,
      showCategoryTiles: true,
      showAudienceLinks: true,
    });
    expect(body.homepage.occasionTiles).toEqual([
      { id: 'the-thao', occasionCode: 'THE_THAO', label: 'Vận động', imageUrl: '/images/a.jpg' },
      { id: 'cong-so', occasionCode: 'CONG_SO', label: 'Đi làm', imageUrl: '' },
      { id: 'hang-ngay', occasionCode: 'HANG_NGAY', label: '', imageUrl: '' },
    ]);
  });

  it('chọn dịp đã có ô khác bị khoá; bỏ ô và đổi dịp gửi đúng mã', async () => {
    stubUploadConfig();
    mockRequest
      .mockResolvedValueOnce(sampleSettings({ homepage: v2Homepage }))
      .mockResolvedValueOnce(sampleSettings({ homepage: v2Homepage }));
    const user = userEvent.setup();
    renderPage();

    const selects = await screen.findAllByLabelText(/^Dịp mặc/);
    await waitFor(() =>
      expect(within(selects[0]!).getByRole('option', { name: 'Thể thao' })).toBeDisabled(),
    );
    await user.selectOptions(selects[0]!, 'DU_LICH');
    await user.click(screen.getByRole('button', { name: 'Bỏ ô Vận động' }));
    await user.click(screen.getByRole('button', { name: 'Lưu cài đặt' }));

    await waitFor(() => expect(sentPatchBody()).toBeDefined());
    expect(sentPatchBody().homepage.occasionTiles).toEqual([
      { id: 'cong-so', occasionCode: 'DU_LICH', label: '', imageUrl: '' },
    ]);
  });

  it('ô dùng dịp đang tắt hiện cảnh báo và chặn lưu trên client', async () => {
    stubUploadConfig();
    mockRequest.mockResolvedValueOnce(
      sampleSettings({
        homepage: {
          ...v2Homepage,
          occasionTiles: [{ id: 'le-hoi', occasionCode: 'LE_HOI', label: '', imageUrl: '' }],
        },
      }),
    );
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText(/Dịp này đang tắt/)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Hotline/i), '9');
    await user.click(screen.getByRole('button', { name: 'Lưu cài đặt' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/dịp đang tắt/);
    expect(mockRequest).toHaveBeenCalledTimes(1);
  });

  it('không tải được danh sách dịp thì vẫn sửa được ô hiện có, nút thêm ô bị khoá', async () => {
    stubUploadConfig();
    mockOccasionState.fail = true;
    mockRequest.mockResolvedValueOnce(sampleSettings({ homepage: v2Homepage }));
    renderPage();

    expect(await screen.findByText(/Không tải được danh sách dịp đang bật/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '+ Thêm ô dịp' })).toBeDisabled();
    expect(screen.getAllByLabelText(/^Nhãn trên ô/)).toHaveLength(2);
  });

  it('hero: gợi ý để trống ảnh dùng biểu tượng; Bỏ ảnh banner gửi imageUrl rỗng', async () => {
    stubUploadConfig();
    mockRequest
      .mockResolvedValueOnce(sampleSettings({ homepage: v2Homepage }))
      .mockResolvedValueOnce(sampleSettings({ homepage: v2Homepage }));
    const user = userEvent.setup();
    renderPage();

    expect(
      await screen.findByText(/Để trống ảnh để dùng khối chữ và biểu tượng/),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Bỏ ảnh banner' }));
    expect(screen.getByLabelText(/Đường dẫn ảnh banner/i)).toHaveValue('');
    await user.click(screen.getByRole('button', { name: 'Lưu cài đặt' }));

    await waitFor(() => expect(sentPatchBody()).toBeDefined());
    expect(sentPatchBody().homepage.hero.imageUrl).toBe('');
    expect(sentPatchBody().homepage.hero).not.toHaveProperty('imageUploadKey');
  });

  it('hiển thị thanh neo 4 mục cài đặt và thanh Lưu dính đáy chỉ hiện khi có thay đổi chưa lưu', async () => {
    stubUploadConfig();
    const initial = sampleSettings();
    const updated = sampleSettings({ hotline: '1900 9999', updatedAt: '2026-12-03T10:05:00.000Z' });
    mockRequest.mockResolvedValueOnce(initial).mockResolvedValueOnce(updated);
    const user = userEvent.setup();
    renderPage();

    await screen.findByLabelText(/Hotline/i);

    const anchorNav = screen.getByRole('navigation', { name: 'Mục cài đặt' });
    expect(within(anchorNav).getByRole('link', { name: 'Cửa hàng' })).toHaveAttribute(
      'href',
      '#settings-shop-heading',
    );
    expect(within(anchorNav).getByRole('link', { name: 'Banner' })).toHaveAttribute(
      'href',
      '#settings-banner-heading',
    );
    expect(within(anchorNav).getByRole('link', { name: 'Ô dịp mặc' })).toHaveAttribute(
      'href',
      '#settings-occasion-heading',
    );
    expect(within(anchorNav).getByRole('link', { name: 'Khối sản phẩm' })).toHaveAttribute(
      'href',
      '#settings-blocks-heading',
    );

    // Chưa chỉnh sửa thì không hiện thanh Lưu dính đáy
    expect(screen.queryByRole('region', { name: 'Thay đổi chưa lưu' })).not.toBeInTheDocument();

    // Sửa 1 ô -> hiện thanh Lưu dính đáy; Hoàn tác -> ẩn thanh và trả giá trị cũ
    const hotlineInput = screen.getByLabelText(/Hotline/i);
    await user.clear(hotlineInput);
    await user.type(hotlineInput, '1900 9999');

    const saveBar = screen.getByRole('region', { name: 'Thay đổi chưa lưu' });
    expect(within(saveBar).getByText('Có thay đổi chưa lưu')).toBeInTheDocument();

    await user.click(within(saveBar).getByRole('button', { name: 'Hoàn tác' }));
    expect(hotlineInput).toHaveValue('1900 6868');
    expect(screen.queryByRole('region', { name: 'Thay đổi chưa lưu' })).not.toBeInTheDocument();

    // Sửa lại và lưu từ thanh dính -> gọi PATCH và ẩn thanh sau khi lưu xong
    await user.clear(hotlineInput);
    await user.type(hotlineInput, '1900 9999');
    const saveBarAgain = screen.getByRole('region', { name: 'Thay đổi chưa lưu' });
    await user.click(within(saveBarAgain).getByRole('button', { name: 'Lưu cài đặt' }));

    await waitFor(() => expect(sentPatchBody()?.hotline).toBe('1900 9999'));
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Thay đổi chưa lưu' })).not.toBeInTheDocument(),
    );
  });

  it('cuộn vùng thông báo lỗi vào khung nhìn khi lưu từ thanh dính đáy mà gặp lỗi kiểm tra', async () => {
    stubUploadConfig();
    mockRequest.mockResolvedValueOnce(sampleSettings());
    const scrollIntoView = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: scrollIntoView,
    });
    const user = userEvent.setup();
    renderPage();

    const shopNameInput = await screen.findByLabelText(/Tên cửa hàng/i);
    await user.clear(shopNameInput);

    const saveBar = screen.getByRole('region', { name: 'Thay đổi chưa lưu' });
    await user.click(within(saveBar).getByRole('button', { name: 'Lưu cài đặt' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Tên cửa hàng không được để trống.');
    expect(scrollIntoView).toHaveBeenCalled();
  });
});
