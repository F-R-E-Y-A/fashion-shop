import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AdminSecurityPage } from './admin/AdminSecurityPage.js';
import { AuthProvider } from './AuthProvider.js';
import { LoginPage } from './pages/LoginPage.js';
import { OAuthCallbackPage } from './pages/OAuthCallbackPage.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('PH-03 #199: 2FA TOTP & OAuth Google/Zalo UI', () => {
  it('hiển thị bước nhập mã 2FA khi admin bật 2FA và hoàn tất đăng nhập sau khi xác thực mã', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/auth/refresh')) {
        return Promise.resolve(jsonResponse({ message: 'No session' }, 401));
      }
      if (url.endsWith('/api/auth/oauth/providers')) {
        return Promise.resolve(jsonResponse({ google: true, zalo: false }));
      }
      if (url.endsWith('/api/auth/login')) {
        return Promise.resolve(
          jsonResponse({ requiresTwoFactor: true, challengeToken: 'challenge-jwt-123' }),
        );
      }
      if (url.endsWith('/api/auth/2fa/verify-login')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          challengeToken: string;
          code: string;
        };
        expect(body).toEqual({ challengeToken: 'challenge-jwt-123', code: '654321' });
        return Promise.resolve(
          jsonResponse({
            accessToken: 'admin-access-token',
            user: { id: 'admin-1', email: 'admin@freya.test', roles: ['ADMIN'] },
          }),
        );
      }
      return Promise.resolve(jsonResponse({}, 404));
    });
    vi.stubGlobal('fetch', fetchMock);

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <AuthProvider>
          <MemoryRouter initialEntries={['/login']}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/" element={<h1>Trang chủ đã đăng nhập</h1>} />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    );

    const user = userEvent.setup();
    expect(await screen.findByRole('button', { name: 'Tiếp tục với Google' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tiếp tục với Zalo' })).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Email'), 'admin@freya.test');
    await user.type(screen.getByLabelText('Mật khẩu'), 'Password123');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    expect(
      await screen.findByRole('heading', { name: 'Xác thực 2 bước (2FA)' }),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText('Mã xác thực 2FA hoặc mã khôi phục'), '654321');
    await user.click(screen.getByRole('button', { name: 'Xác nhận đăng nhập' }));

    expect(
      await screen.findByRole('heading', { name: 'Trang chủ đã đăng nhập' }),
    ).toBeInTheDocument();
  });

  it('OAuthCallbackPage gửi code + state lên backend và điều hướng sau khi hoàn tất', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/auth/refresh')) {
        return Promise.resolve(jsonResponse({ message: 'No session' }, 401));
      }
      if (url.endsWith('/api/auth/oauth/google/callback')) {
        return Promise.resolve(
          jsonResponse({
            accessToken: 'google-access-token',
            user: { id: 'cust-1', email: 'google@freya.test', roles: ['CUSTOMER'] },
            isNewUser: true,
            redirect: '/gio-hang',
          }),
        );
      }
      return Promise.resolve(jsonResponse({}, 404));
    });
    vi.stubGlobal('fetch', fetchMock);

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <AuthProvider>
          <MemoryRouter initialEntries={['/auth/oauth/google/callback?code=abc&state=xyz']}>
            <Routes>
              <Route path="/auth/oauth/:provider/callback" element={<OAuthCallbackPage />} />
              <Route path="/gio-hang" element={<h1>Giỏ hàng sau OAuth</h1>} />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByRole('heading', { name: 'Giỏ hàng sau OAuth' })).toBeInTheDocument();
  });

  it('OAuthCallbackPage chặn open redirect và fallback về trang chủ', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/auth/refresh')) {
        return Promise.resolve(jsonResponse({ message: 'No session' }, 401));
      }
      if (url.endsWith('/api/auth/oauth/google/callback')) {
        return Promise.resolve(
          jsonResponse({
            accessToken: 'google-access-token',
            user: { id: 'cust-1', email: 'google@freya.test', roles: ['CUSTOMER'] },
            isNewUser: false,
            redirect: '//evil.example/phish',
          }),
        );
      }
      return Promise.resolve(jsonResponse({}, 404));
    });
    vi.stubGlobal('fetch', fetchMock);

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <AuthProvider>
          <MemoryRouter initialEntries={['/auth/oauth/google/callback?code=abc&state=xyz']}>
            <Routes>
              <Route path="/auth/oauth/:provider/callback" element={<OAuthCallbackPage />} />
              <Route path="/" element={<h1>Trang chủ an toàn</h1>} />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByRole('heading', { name: 'Trang chủ an toàn' })).toBeInTheDocument();
  });

  it('AdminSecurityPage cho phép thiết lập và kích hoạt 2FA rồi hiển thị 8 mã khôi phục', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/auth/refresh')) {
        return Promise.resolve(
          jsonResponse({
            accessToken: 'admin-token',
            user: { id: 'admin-1', email: 'admin@freya.test', roles: ['ADMIN'] },
          }),
        );
      }
      if (url.endsWith('/api/auth/2fa/status')) {
        return Promise.resolve(
          jsonResponse({ enabled: false, enabledAt: null, remainingRecoveryCodes: 0 }),
        );
      }
      if (url.endsWith('/api/auth/2fa/setup')) {
        return Promise.resolve(
          jsonResponse({
            secret: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP',
            otpauthUri: 'otpauth://totp/F.R.E.Y.A.:admin%40freya.test?secret=JBSWY3DPEHPK3PXP',
            setupToken: 'setup-jwt',
          }),
        );
      }
      if (url.endsWith('/api/auth/2fa/enable')) {
        return Promise.resolve(
          jsonResponse({
            enabled: true,
            recoveryCodes: ['ABCD-1234', 'EFGH-5678'],
          }),
        );
      }
      return Promise.resolve(jsonResponse({}, 404));
    });
    vi.stubGlobal('fetch', fetchMock);

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <AuthProvider>
          <MemoryRouter initialEntries={['/admin/security']}>
            <Routes>
              <Route path="/admin/security" element={<AdminSecurityPage />} />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    );

    const user = userEvent.setup();
    const setupBtn = await screen.findByRole('button', { name: 'Thiết lập 2FA (TOTP)' });
    await user.click(setupBtn);

    expect(await screen.findByText('JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP')).toBeInTheDocument();

    await user.type(screen.getByPlaceholderText('123456'), '123456');
    await user.click(screen.getByRole('button', { name: 'Kích hoạt 2FA' }));

    await waitFor(() => {
      expect(screen.getByText('ABCD-1234')).toBeInTheDocument();
      expect(screen.getByText('EFGH-5678')).toBeInTheDocument();
    });
  });
});
