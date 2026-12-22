import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/core';

import { MemberBenefits } from './components/MemberBenefits.js';
import { SaveOrderSignup } from './components/SaveOrderSignup.js';

const { offer, settings, register } = vi.hoisted(() => ({
  offer: {
    current: null as null | {
      discountType: 'FIXED_AMOUNT';
      discountValue: string;
      maxDiscountAmount: null;
      minOrderAmount: string | null;
    },
  },
  settings: { current: { freeShipThreshold: '500000.00', memberFreeShipThreshold: '350000.00' } },
  register: vi.fn(),
}));
vi.mock('@/features/promotions', () => ({
  useWelcomeOffer: () => offer.current,
  welcomeOfferAmount: (value: { discountValue: string }) =>
    `${Number(value.discountValue).toLocaleString('vi-VN')} ₫`,
}));
vi.mock('@/features/settings', () => ({ usePublicShopSettings: () => settings.current }));
vi.mock('./api/index.js', () => ({
  register,
  getOAuthProviders: vi.fn(async () => ({ google: true, zalo: false })),
  getOAuthUrl: vi.fn(),
}));

function Probe() {
  const location = useLocation();
  return <p data-testid="probe">{`${location.pathname} ${JSON.stringify(location.state)}`}</p>;
}

function showSignup() {
  render(
    <MemoryRouter initialEntries={['/don-hang/o1']}>
      <Routes>
        <Route
          path="/don-hang/:id"
          element={
            <SaveOrderSignup
              defaultEmail="khach@fixture.test"
              from="/tai-khoan/don-hang"
              submitLabel="Lưu đơn và nhận 50.000 ₫"
            />
          }
        />
        <Route path="*" element={<Probe />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  offer.current = null;
  settings.current = { freeShipThreshold: '500000.00', memberFreeShipThreshold: '350000.00' };
  register.mockReset();
});

describe('ADR-238 khối quyền lợi thành viên', () => {
  it('quyền lợi 3: ba dòng lấy số từ cài đặt và mã chào mừng; không có mã thì bỏ dòng mã', () => {
    offer.current = {
      discountType: 'FIXED_AMOUNT',
      discountValue: '50000.00',
      maxDiscountAmount: null,
      minOrderAmount: '300000.00',
    };
    const { unmount } = render(<MemberBenefits context="next" />);
    const items = screen.getAllByRole('listitem').map((item) => item.textContent);
    expect(items).toEqual([
      expect.stringMatching(/^Freeship từ 350\.000\s₫ \(khách vãng lai: 500\.000\s₫\)$/),
      expect.stringMatching(/^Mã 50\.000 ₫ cho đơn kế tiếp từ 300\.000\s₫$/),
      'Lưu địa chỉ và số đo, lần sau gợi ý cỡ ngay',
    ]);
    unmount();

    offer.current = null;
    settings.current = { freeShipThreshold: '500000.00', memberFreeShipThreshold: '500000.00' };
    render(<MemberBenefits context="first" />);
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      expect.stringMatching(/^Freeship từ 500\.000\s₫$/),
      'Lưu địa chỉ và số đo, lần sau gợi ý cỡ ngay',
    ]);
  });
});

describe('ADR-238 quyền lợi 2: lưu đơn bằng một ô mật khẩu', () => {
  it('email điền sẵn; đăng ký xong sang xác minh email, quay về danh sách đơn để gắn đơn', async () => {
    register.mockResolvedValue({ verificationRequired: true, email: 'khach@fixture.test' });
    showSignup();
    expect(screen.getByLabelText('Email')).toHaveValue('khach@fixture.test');
    expect(screen.getAllByLabelText(/Mật khẩu/)).toHaveLength(1);
    expect(await screen.findByRole('button', { name: 'Tiếp tục với Google' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Mật khẩu'), { target: { value: 'Password123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu đơn và nhận 50.000 ₫' }));
    await waitFor(() =>
      expect(screen.getByTestId('probe')).toHaveTextContent(
        /^\/xac-thuc-email .*"email":"khach@fixture.test".*"from":"\/tai-khoan\/don-hang"/,
      ),
    );
    expect(register).toHaveBeenCalledWith({
      email: 'khach@fixture.test',
      password: 'Password123',
    });
  });

  it('email đã có tài khoản thì mời đăng nhập, giữ đường về danh sách đơn', async () => {
    register.mockRejectedValue(
      new ApiError({
        statusCode: 409,
        code: 'EMAIL_ALREADY_EXISTS',
        message: 'x',
        path: '/auth/register',
        timestamp: '',
      }),
    );
    showSignup();
    fireEvent.change(screen.getByLabelText('Mật khẩu'), { target: { value: 'Password123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu đơn và nhận 50.000 ₫' }));
    const login = await screen.findByRole('link', { name: 'Đăng nhập' });
    fireEvent.click(login);
    expect(screen.getByTestId('probe')).toHaveTextContent(
      /^\/login .*"from":"\/tai-khoan\/don-hang"/,
    );
  });
});
