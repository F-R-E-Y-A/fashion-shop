import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { StoreLayout } from '@/app/StoreLayout';

vi.mock('@/features/products', () => ({
  CategoryMenu: () => <nav data-testid="mock-category-menu" />,
  SearchTrigger: () => <button type="button">Tìm kiếm</button>,
}));

vi.mock('@/features/cart', () => ({
  cartKeys: { all: ['cart'], current: () => ['cart', 'current'] },
  CartAddedToast: () => null,
  getCart: () => Promise.resolve({ cartId: '', items: [], total: '0', itemCount: 0 }),
}));
vi.mock('@/features/notifications', () => ({
  NotificationBell: () => null,
  NotificationPage: () => null,
}));
vi.mock('@/features/settings', () => ({
  AdminSettingsPage: () => null,
  isExternalHttpUrl: (v: string) => /^https?:\/\//i.test(v.trim()),
  isSafeSettingUrl: () => true,
  usePublicShopSettings: () => ({
    shopName: 'F.R.E.Y.A.',
    taxCode: '',
    hotline: '',
    freeShipThreshold: '500000.00',
    homepage: {
      announcement: { enabled: false, text: '', linkUrl: '' },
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

import { AuthProvider, useAuth } from './AuthProvider.js';
import { ChangePasswordPage } from './pages/ChangePasswordPage.js';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage.js';
import { LoginPage } from './pages/LoginPage.js';
import { RegisterPage } from './pages/RegisterPage.js';
import { ResetPasswordPage } from './pages/ResetPasswordPage.js';
import { VerifyEmailPage } from './pages/VerifyEmailPage.js';
import { RequireAuth } from './RequireAuth.js';

const authenticated = {
  accessToken: 'access-token',
  user: { id: 'user-1', email: 'customer@example.com', roles: ['CUSTOMER'] },
};

const unauthorized = {
  statusCode: 401,
  code: 'UNAUTHORIZED',
  message: 'Khong duoc phep truy cap',
  path: '/auth/refresh',
  timestamp: new Date().toISOString(),
};

function mockResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

function mockFetch(...responses: Response[]) {
  vi.mocked(fetch).mockImplementation(async (input) => {
    if (String(input).endsWith('/auth/oauth/providers')) {
      return mockResponse({ google: false, zalo: false });
    }
    const response = responses.shift();
    if (!response) throw new Error(`Unexpected fetch: ${String(input)}`);
    return response;
  });
}

function renderWithRoutes(initialPath: '/login' | '/register') {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/xac-thuc-email" element={<VerifyEmailPage />} />
          <Route path="/" element={<p>Đã đăng nhập</p>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

/** VerifyEmailPage does not use AuthProvider: it only calls the OTP endpoints directly. */
function renderVerifyPage(initialEmail = 'customer@example.com') {
  return render(
    <MemoryRouter
      initialEntries={[{ pathname: '/xac-thuc-email', state: { email: initialEmail } }]}
    >
      <Routes>
        <Route path="/xac-thuc-email" element={<VerifyEmailPage />} />
        <Route path="/login" element={<p>Trang đăng nhập</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

/** Neither password-recovery page uses AuthProvider: they only call the OTP endpoints directly. */
function renderForgotPasswordPage() {
  return render(
    <MemoryRouter initialEntries={['/quen-mat-khau']}>
      <Routes>
        <Route path="/quen-mat-khau" element={<ForgotPasswordPage />} />
        <Route path="/dat-lai-mat-khau" element={<p>Trang đặt lại mật khẩu</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

function renderResetPasswordPage(initialEmail = 'customer@example.com') {
  return render(
    <MemoryRouter
      initialEntries={[{ pathname: '/dat-lai-mat-khau', state: { email: initialEmail } }]}
    >
      <Routes>
        <Route path="/dat-lai-mat-khau" element={<ResetPasswordPage />} />
        <Route path="/login" element={<p>Trang đăng nhập</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

/** Unlike the OTP pages, ChangePasswordPage needs AuthProvider; StoreLayout shows the auth state. */
function renderChangePasswordPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={['/tai-khoan/doi-mat-khau']}>
          <Routes>
            <Route element={<StoreLayout />}>
              <Route element={<RequireAuth />}>
                <Route path="/tai-khoan/doi-mat-khau" element={<ChangePasswordPage />} />
              </Route>
              <Route path="/login" element={<LoginPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

async function fillChangePasswordForm(
  user: ReturnType<typeof userEvent.setup>,
  values: { current: string; next: string; confirm: string },
) {
  await user.type(await screen.findByLabelText('Mật khẩu hiện tại'), values.current);
  await user.type(screen.getByLabelText('Mật khẩu mới'), values.next);
  await user.type(screen.getByLabelText('Xác nhận mật khẩu mới'), values.confirm);
  await user.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }));
}

function renderStore() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter>
          <Routes>
            <Route element={<StoreLayout />}>
              <Route index element={<p>Cửa hàng</p>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

function AuthenticatedProbe() {
  const { authenticatedRequest, isLoading } = useAuth();
  const [result, setResult] = useState('');

  return (
    <button
      type="button"
      disabled={isLoading}
      onClick={() => {
        void authenticatedRequest<{ value: string }>('/protected').then((response) =>
          setResult(response.value),
        );
      }}
    >
      {result || 'Gọi API bảo vệ'}
    </button>
  );
}

describe('Account authentication (PH3)', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows guest navbar after bootstrap cannot refresh a session', async () => {
    mockFetch(
      mockResponse(
        {
          statusCode: 401,
          code: 'UNAUTHORIZED',
          message: 'Khong duoc phep truy cap',
          path: '/auth/refresh',
          timestamp: new Date().toISOString(),
        },
        401,
      ),
    );

    renderStore();

    expect(await screen.findByRole('link', { name: 'Đăng nhập' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Đăng ký' })).toBeInTheDocument();
  });

  it('restores an authenticated navbar and logout clears its local state', async () => {
    mockFetch(mockResponse(authenticated), mockResponse(undefined, 204));
    const user = userEvent.setup();

    renderStore();

    // Navbar da dang nhap nay la avatar dropdown: nut chua email; mo ra moi thay Đăng xuất.
    expect(
      await screen.findByRole('button', { name: 'Tài khoản: customer@example.com' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tài khoản: customer@example.com' }));
    await user.click(screen.getByRole('button', { name: 'Đăng xuất' }));
    expect(await screen.findByRole('link', { name: 'Đăng nhập' })).toBeInTheDocument();
  });

  it('refreshes once and retries an authenticated request once after a 401', async () => {
    const renewed = { ...authenticated, accessToken: 'renewed-access-token' };
    mockFetch(
      mockResponse(authenticated),
      mockResponse(unauthorized, 401),
      mockResponse(renewed),
      mockResponse({ value: 'ok' }),
    );
    const user = userEvent.setup();

    render(
      <AuthProvider>
        <AuthenticatedProbe />
      </AuthProvider>,
    );

    await user.click(await screen.findByRole('button', { name: 'Gọi API bảo vệ' }));
    expect(await screen.findByRole('button', { name: 'ok' })).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(4);
    expect(vi.mocked(fetch).mock.calls[3]?.[1]).toMatchObject({
      headers: expect.objectContaining({ Authorization: 'Bearer renewed-access-token' }),
    });
  });

  it('logs in and navigates with in-memory authentication state', async () => {
    mockFetch(mockResponse({}, 401), mockResponse(authenticated));
    const user = userEvent.setup();

    renderWithRoutes('/login');
    await user.type(await screen.findByLabelText('Email'), 'customer@example.com');
    await user.type(screen.getByLabelText('Mật khẩu'), 'Password123');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    expect(await screen.findByText('Đã đăng nhập')).toBeInTheDocument();
  });

  it('shows a generic login error', async () => {
    mockFetch(mockResponse({}, 401), mockResponse({}, 401));
    const user = userEvent.setup();

    renderWithRoutes('/login');
    await user.type(await screen.findByLabelText('Email'), 'customer@example.com');
    await user.type(screen.getByLabelText('Mật khẩu'), 'WrongPassword123');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Email hoặc mật khẩu không đúng.');
  });

  it('registers and navigates to the verify-email page without authenticating', async () => {
    mockFetch(
      mockResponse({}, 401),
      mockResponse({ verificationRequired: true, email: 'customer@example.com' }, 201),
    );
    const user = userEvent.setup();

    renderWithRoutes('/register');
    await user.type(await screen.findByLabelText('Email'), 'customer@example.com');
    await user.type(screen.getByLabelText('Mật khẩu'), 'Password123');
    await user.type(screen.getByLabelText('Xác nhận mật khẩu'), 'Password123');
    await user.click(screen.getByRole('button', { name: 'Đăng ký' }));

    expect(await screen.findByText(/Nhập mã 6 số/)).toBeInTheDocument();
  });

  it('shows a clear register error', async () => {
    mockFetch(mockResponse({}, 401), mockResponse({}, 400));
    const user = userEvent.setup();

    renderWithRoutes('/register');
    await user.type(await screen.findByLabelText('Email'), 'customer@example.com');
    await user.type(screen.getByLabelText('Mật khẩu'), 'Password123');
    await user.type(screen.getByLabelText('Xác nhận mật khẩu'), 'Password123');
    await user.click(screen.getByRole('button', { name: 'Đăng ký' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Không thể đăng ký. Hãy kiểm tra thông tin và thử lại.',
    );
  });

  it('shows an email-not-verified message with a link to verify-email on login', async () => {
    mockFetch(
      mockResponse({}, 401),
      mockResponse(
        {
          statusCode: 401,
          code: 'EMAIL_NOT_VERIFIED',
          message: 'Tai khoan chua xac thuc email',
          path: '/auth/login',
          timestamp: new Date().toISOString(),
        },
        401,
      ),
    );
    const user = userEvent.setup();

    renderWithRoutes('/login');
    await user.type(await screen.findByLabelText('Email'), 'pending@example.com');
    await user.type(screen.getByLabelText('Mật khẩu'), 'Password123');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Email chưa được xác thực.');
    expect(screen.getByRole('link', { name: 'Xác thực ngay' })).toBeInTheDocument();
  });

  it('verifies the OTP and shows a success state with a login CTA', async () => {
    mockFetch(mockResponse({ verified: true }));
    const user = userEvent.setup();

    renderVerifyPage();
    await user.type(screen.getByLabelText('Mã xác thực'), '123456');
    await user.click(screen.getByRole('button', { name: 'Xác thực' }));

    expect(await screen.findByRole('status')).toHaveTextContent('đã được xác thực');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập ngay' }));
    expect(await screen.findByText('Trang đăng nhập')).toBeInTheDocument();
  });

  it('shows an invalid-code error and lets the user retry', async () => {
    mockFetch(
      mockResponse(
        {
          statusCode: 400,
          code: 'OTP_INVALID',
          message: 'Ma xac thuc khong dung',
          path: '/auth/verify-email',
          timestamp: new Date().toISOString(),
        },
        400,
      ),
    );
    const user = userEvent.setup();

    renderVerifyPage();
    await user.type(screen.getByLabelText('Mã xác thực'), '000000');
    await user.click(screen.getByRole('button', { name: 'Xác thực' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Mã xác thực không đúng hoặc đã hết hạn. Hãy kiểm tra lại email và mã, hoặc bấm gửi lại mã mới.',
    );
  });

  it('shows an expired-code error', async () => {
    mockFetch(
      mockResponse(
        {
          statusCode: 400,
          code: 'OTP_EXPIRED',
          message: 'Ma xac thuc da het han',
          path: '/auth/verify-email',
          timestamp: new Date().toISOString(),
        },
        400,
      ),
    );
    const user = userEvent.setup();

    renderVerifyPage();
    await user.type(screen.getByLabelText('Mã xác thực'), '123456');
    await user.click(screen.getByRole('button', { name: 'Xác thực' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Mã xác thực đã hết hạn');
  });

  it('resends the code and disables the resend button during cooldown', async () => {
    mockFetch(mockResponse({ accepted: true }));
    const user = userEvent.setup();

    renderVerifyPage();
    await user.click(screen.getByRole('button', { name: 'Gửi lại mã' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Yêu cầu đã được tiếp nhận');
    expect(screen.getByRole('button', { name: /Gửi lại sau \d+s/ })).toBeDisabled();
  });

  it('shows a forgot-password link on the login page', async () => {
    mockFetch(mockResponse({}, 401));

    renderWithRoutes('/login');

    expect(await screen.findByRole('link', { name: 'Quên mật khẩu?' })).toHaveAttribute(
      'href',
      '/quen-mat-khau',
    );
  });

  it('automatically navigates to the OTP step when the backend accepts the request for an eligible account', async () => {
    mockFetch(mockResponse({ accepted: true }));
    const user = userEvent.setup();

    renderForgotPasswordPage();
    await user.type(screen.getByLabelText('Email'), 'customer@example.com');
    await user.click(screen.getByRole('button', { name: 'Gửi mã đặt lại mật khẩu' }));

    expect(await screen.findByText('Trang đặt lại mật khẩu')).toBeInTheDocument();
  });

  it('shows the exact same automatic transition for an unknown email (indistinguishable from an eligible one)', async () => {
    mockFetch(mockResponse({ accepted: true }));
    const user = userEvent.setup();

    renderForgotPasswordPage();
    await user.type(screen.getByLabelText('Email'), 'never-registered@example.com');
    await user.click(screen.getByRole('button', { name: 'Gửi mã đặt lại mật khẩu' }));

    expect(await screen.findByText('Trang đặt lại mật khẩu')).toBeInTheDocument();
  });

  it('shows a retry error, not navigation, when the request fails', async () => {
    mockFetch(mockResponse({}, 500));
    const user = userEvent.setup();

    renderForgotPasswordPage();
    await user.type(screen.getByLabelText('Email'), 'customer@example.com');
    await user.click(screen.getByRole('button', { name: 'Gửi mã đặt lại mật khẩu' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Không thể gửi yêu cầu lúc này. Vui lòng thử lại.',
    );
    expect(screen.queryByText('Trang đặt lại mật khẩu')).not.toBeInTheDocument();
  });

  it('shows an OTP-expired error on verify-password-reset-otp without leaving the form', async () => {
    mockFetch(
      mockResponse(
        {
          statusCode: 400,
          code: 'OTP_EXPIRED',
          message: 'Ma xac thuc da het han',
          path: '/auth/verify-password-reset-otp',
          timestamp: new Date().toISOString(),
        },
        400,
      ),
    );
    const user = userEvent.setup();

    renderResetPasswordPage();
    await user.type(screen.getByLabelText('Mã đặt lại mật khẩu'), '123456');
    await user.click(screen.getByRole('button', { name: 'Xác thực mã' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Mã xác thực đã hết hạn');
  });

  it('verifies OTP, transitions to step 3, and rejects mismatched password confirmation without calling reset API', async () => {
    mockFetch(mockResponse({ resetToken: 'mock-grant-token-12345678901234567890123456789012' }));
    const user = userEvent.setup();

    renderResetPasswordPage();
    await user.type(screen.getByLabelText('Mã đặt lại mật khẩu'), '123456');
    await user.click(screen.getByRole('button', { name: 'Xác thực mã' }));

    expect(await screen.findByLabelText('Mật khẩu mới')).toBeInTheDocument();

    (fetch as ReturnType<typeof vi.fn>).mockClear();

    await user.type(screen.getByLabelText('Mật khẩu mới'), 'NewPassword123');
    await user.type(screen.getByLabelText('Xác nhận mật khẩu mới'), 'DifferentPassword123');
    await user.click(screen.getByRole('button', { name: 'Đặt lại mật khẩu' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Mật khẩu xác nhận không khớp.');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('verifies OTP, resets the password in step 3, and shows a success state with a login CTA', async () => {
    mockFetch(
      mockResponse({ resetToken: 'mock-grant-token-12345678901234567890123456789012' }),
      mockResponse({ reset: true }),
    );
    const user = userEvent.setup();

    renderResetPasswordPage();
    await user.type(screen.getByLabelText('Mã đặt lại mật khẩu'), '123456');
    await user.click(screen.getByRole('button', { name: 'Xác thực mã' }));

    expect(await screen.findByLabelText('Mật khẩu mới')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Mật khẩu mới'), 'NewPassword123');
    await user.type(screen.getByLabelText('Xác nhận mật khẩu mới'), 'NewPassword123');
    await user.click(screen.getByRole('button', { name: 'Đặt lại mật khẩu' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Mật khẩu đã được đặt lại');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập ngay' }));
    expect(await screen.findByText('Trang đăng nhập')).toBeInTheDocument();
  });

  describe('change password', () => {
    it('redirects an unauthenticated visitor to the login page instead of showing the form', async () => {
      mockFetch(mockResponse({}, 401));

      renderChangePasswordPage();

      expect(await screen.findByRole('heading', { name: 'Đăng nhập' })).toBeInTheDocument();
      expect(screen.queryByLabelText('Mật khẩu hiện tại')).not.toBeInTheDocument();
    });

    it('shows the form and a navbar link to it for an authenticated user', async () => {
      mockFetch(mockResponse(authenticated));
      const user = userEvent.setup();

      renderChangePasswordPage();

      expect(await screen.findByLabelText('Mật khẩu hiện tại')).toBeInTheDocument();
      expect(screen.getByLabelText('Mật khẩu mới')).toBeInTheDocument();
      expect(screen.getByLabelText('Xác nhận mật khẩu mới')).toBeInTheDocument();
      // Doi mat khau gio la tab trong tai khoan (PH-03 AuthLayout), khong con trang roi /doi-mat-khau.
      // Link nam trong dropdown avatar: mo ra roi moi thay.
      await user.click(
        await screen.findByRole('button', { name: 'Tài khoản: customer@example.com' }),
      );
      expect(screen.getByRole('link', { name: 'Đổi mật khẩu' })).toHaveAttribute(
        'href',
        '/tai-khoan/doi-mat-khau',
      );
    });

    it('rejects a mismatched confirmation without calling the API', async () => {
      mockFetch(mockResponse(authenticated));
      const user = userEvent.setup();

      renderChangePasswordPage();
      await fillChangePasswordForm(user, {
        current: 'Password123',
        next: 'NewPassword123',
        confirm: 'DifferentPassword123',
      });

      expect(await screen.findByRole('alert')).toHaveTextContent('Mật khẩu xác nhận không khớp.');
      expect(fetch).toHaveBeenCalledTimes(1); // only the session-restore call at mount
    });

    it('rejects a new password equal to the current one without calling the API', async () => {
      mockFetch(mockResponse(authenticated));
      const user = userEvent.setup();

      renderChangePasswordPage();
      await fillChangePasswordForm(user, {
        current: 'Password123',
        next: 'Password123',
        confirm: 'Password123',
      });

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Mật khẩu mới phải khác mật khẩu hiện tại.',
      );
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('shows a wrong-current-password error, stays signed in, and does not refresh-retry', async () => {
      mockFetch(
        mockResponse(authenticated),
        mockResponse(
          {
            statusCode: 400,
            code: 'CURRENT_PASSWORD_INVALID',
            message: 'Mat khau hien tai khong dung',
            path: '/auth/change-password',
            timestamp: new Date().toISOString(),
          },
          400,
        ),
      );
      const user = userEvent.setup();

      renderChangePasswordPage();
      await fillChangePasswordForm(user, {
        current: 'WrongPassword123',
        next: 'NewPassword123',
        confirm: 'NewPassword123',
      });

      expect(await screen.findByRole('alert')).toHaveTextContent('Mật khẩu hiện tại không đúng.');
      // Van dang nhap: avatar (chua email) con tren header.
      expect(
        screen.getByRole('button', { name: 'Tài khoản: customer@example.com' }),
      ).toBeInTheDocument();
      expect(fetch).toHaveBeenCalledTimes(2); // restore + change-password, no /auth/refresh retry
    });

    it('shows a server error message without leaking backend details and stays signed in', async () => {
      mockFetch(
        mockResponse(authenticated),
        mockResponse({ statusCode: 500, code: 'INTERNAL_SERVER_ERROR', message: 'boom' }, 500),
      );
      const user = userEvent.setup();

      renderChangePasswordPage();
      await fillChangePasswordForm(user, {
        current: 'Password123',
        next: 'NewPassword123',
        confirm: 'NewPassword123',
      });

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('Không thể đổi mật khẩu. Hãy thử lại.');
      expect(alert).not.toHaveTextContent('boom');
      expect(
        screen.getByRole('button', { name: 'Tài khoản: customer@example.com' }),
      ).toBeInTheDocument();
    });

    it('BUG-009 sends only the two passwords, clears auth state and navigates to /login with status notice under RequireAuth', async () => {
      mockFetch(mockResponse(authenticated), mockResponse(undefined, 204));
      const user = userEvent.setup();

      renderChangePasswordPage();
      await screen.findByRole('button', { name: 'Tài khoản: customer@example.com' });
      await fillChangePasswordForm(user, {
        current: 'Password123',
        next: 'NewPassword123',
        confirm: 'NewPassword123',
      });

      expect(await screen.findByRole('heading', { name: 'Đăng nhập' })).toBeInTheDocument();
      expect(await screen.findByRole('status')).toHaveTextContent(
        'Mật khẩu đã được thay đổi. Vui lòng đăng nhập lại.',
      );

      const [, changeCall] = vi.mocked(fetch).mock.calls;
      expect(String(changeCall?.[0])).toContain('/auth/change-password');
      expect(JSON.parse(String(changeCall?.[1]?.body))).toEqual({
        currentPassword: 'Password123',
        newPassword: 'NewPassword123',
      });

      expect(await screen.findByRole('link', { name: 'Đăng nhập' })).toBeInTheDocument();
      expect(screen.queryByText('customer@example.com')).not.toBeInTheDocument();
    });

    it('sends the user to the login page when the session expired and cannot be refreshed', async () => {
      mockFetch(
        mockResponse(authenticated),
        mockResponse(unauthorized, 401), // change-password rejected by AuthGuard
        mockResponse(unauthorized, 401), // the one refresh attempt also fails
      );
      const user = userEvent.setup();

      renderChangePasswordPage();
      await fillChangePasswordForm(user, {
        current: 'Password123',
        next: 'NewPassword123',
        confirm: 'NewPassword123',
      });

      expect(await screen.findByRole('heading', { name: 'Đăng nhập' })).toBeInTheDocument();
      const nonOAuthCalls = vi
        .mocked(fetch)
        .mock.calls.filter(([url]) => !String(url).endsWith('/auth/oauth/providers'));
      expect(nonOAuthCalls).toHaveLength(3);
    });

    it('does not keep passwords in web storage or the URL', async () => {
      mockFetch(mockResponse(authenticated), mockResponse(undefined, 204));
      const setItem = vi.spyOn(Storage.prototype, 'setItem');
      const user = userEvent.setup();

      renderChangePasswordPage();
      await fillChangePasswordForm(user, {
        current: 'Password123',
        next: 'NewPassword123',
        confirm: 'NewPassword123',
      });
      await screen.findByRole('status');

      // Doi mat khau ghi dau phien ngau nhien (ADR-026) nen setItem duoc goi; kiem truc tiep rang
      // khong lan ghi nao, khong gia tri nao trong storage chua mat khau (ca hai deu chua 'Password123').
      for (const [key, value] of setItem.mock.calls) {
        expect(`${key}=${value}`).not.toContain('Password123');
      }
      expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain('Password123');
      expect(window.location.href).not.toContain('Password123');
      setItem.mockRestore();
    });

    it('BUG-024 LoginPage surfaces 429/5xx/network errors via authErrorMessage instead of wrong password', async () => {
      mockFetch(
        mockResponse(unauthorized, 401),
        mockResponse(
          {
            statusCode: 429,
            code: 'TOO_MANY_REQUESTS',
            message: 'Too many requests',
            path: '/api/auth/login',
            timestamp: '2026-09-28T00:00:00.000Z',
          },
          429,
        ),
      );
      const user = userEvent.setup();
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <MemoryRouter initialEntries={['/login']}>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
              </Routes>
            </MemoryRouter>
          </AuthProvider>
        </QueryClientProvider>,
      );

      await user.type(await screen.findByLabelText('Email'), 'customer@example.com');
      await user.type(screen.getByLabelText('Mật khẩu'), 'Password123');
      await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau.',
      );
    });

    it('BUG-008 & BUG-013 logout clears freya_applied_promotion and failed logout prevents silent session restore on reload', async () => {
      sessionStorage.setItem(
        'freya_applied_promotion',
        JSON.stringify({ kind: 'VOUCHER', code: 'SALE10' }),
      );
      const steps: Array<() => Promise<Response>> = [
        async () => mockResponse(authenticated), // initial mount refresh
        async () => {
          throw new TypeError('Failed to fetch');
        }, // logout network failure
        async () => mockResponse(undefined, 204), // reload retries logout instead of refresh
      ];
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL) => {
          if (String(input).endsWith('/auth/oauth/providers')) {
            return mockResponse({ google: false, zalo: false });
          }
          const next = steps.shift();
          if (!next) throw new Error(`Unexpected fetch: ${String(input)}`);
          return next();
        }),
      );
      const user = userEvent.setup();

      const firstView = renderChangePasswordPage();
      await screen.findByRole('button', { name: 'Tài khoản: customer@example.com' });
      await user.click(screen.getByRole('button', { name: 'Tài khoản: customer@example.com' }));
      await user.click(screen.getByRole('button', { name: 'Đăng xuất' }));

      await screen.findByRole('heading', { name: 'Đăng nhập' });
      expect(sessionStorage.getItem('freya_applied_promotion')).toBeNull();
      expect(localStorage.getItem('fashion-shop:auth-pending-logout')).toBe('1');
      firstView.unmount();

      // Reload (new AuthProvider mount): must call /auth/logout to finish revocation and stay logged out
      renderChangePasswordPage();
      await screen.findByRole('heading', { name: 'Đăng nhập' });
      const authCalls = vi
        .mocked(fetch)
        .mock.calls.filter(([url]) => !String(url).endsWith('/auth/oauth/providers'));
      expect(authCalls[2]?.[0]).toContain('/auth/logout');
      expect(localStorage.getItem('fashion-shop:auth-pending-logout')).toBeNull();
    });
  });
});
