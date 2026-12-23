import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PENDING_SAVE_KEY } from './FindMySize.js';
import { ProductSizing } from './ProductSizing.js';
import type { SizeChart } from './sizing.types.js';

const { auth } = vi.hoisted(() => ({
  auth: {
    current: null as null | {
      user: { id: string };
      authenticatedRequest: ReturnType<typeof vi.fn>;
      getSessionEpoch: () => number;
    },
  },
}));
vi.mock('@/features/account', () => ({ useOptionalAuth: () => auth.current }));

const chart: SizeChart = {
  id: 'chart',
  name: 'Áo thun regular',
  fit: 'REGULAR',
  note: '',
  sizes: [{ id: 'm', code: 'M', system: 'ALPHA', sortOrder: 1 }],
  measurements: [
    { code: 'HEIGHT', name: 'Chiều cao', kind: 'BODY', unit: 'cm', howToMeasure: '', sortOrder: 1 },
  ],
  entries: [{ sizeId: 'm', measurementCode: 'HEIGHT', minValue: 160, maxValue: 170 }],
};
const measurements = {
  heightCm: 165,
  weightKg: 60,
  fitPreference: 'REGULAR',
  chestCm: null,
  waistCm: null,
  hipCm: null,
};

function LoginProbe() {
  const location = useLocation();
  return <p data-testid="login">{JSON.stringify(location.state)}</p>;
}

describe('ADR-238 quyền lợi 4: lưu số đo vào tài khoản', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
    auth.current = null;
  });

  it('UC-03.5/AC9 khách tìm cỡ xong thấy lời mời đăng nhập; bấm thì giữ số đo trong thẻ và sang đăng nhập', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          sizeCode: 'M',
          inStock: true,
          alternateSizeCode: null,
          explanation: 'M phù hợp.',
        }),
      })),
    );
    render(
      <MemoryRouter initialEntries={['/san-pham/ao-thun?color=den']}>
        <Routes>
          <Route
            path="/san-pham/:slug"
            element={
              <ProductSizing chart={chart} productId="p1" colorCode="den" onChoose={vi.fn()} />
            }
          />
          <Route path="/login" element={<LoginProbe />} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText('Chiều cao (cm)'), { target: { value: '165' } });
    fireEvent.change(screen.getByLabelText('Cân nặng (kg)'), { target: { value: '60' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xem gợi ý' }));
    const invite = await screen.findByRole('link', {
      name: 'Đăng nhập để lưu số đo vào tài khoản',
    });
    fireEvent.click(invite);
    expect(JSON.parse(sessionStorage.getItem(PENDING_SAVE_KEY) ?? '{}')).toEqual({
      productId: 'p1',
      measurements,
    });
    expect(screen.getByTestId('login')).toHaveTextContent('"from":"/san-pham/ao-thun?color=den"');
  });

  it('UC-03.5/AC9 đăng nhập xong mở bảng cỡ: lưu số đo đang chờ vào hồ sơ (có đồng ý) rồi xoá', async () => {
    sessionStorage.setItem(PENDING_SAVE_KEY, JSON.stringify({ productId: 'p1', measurements }));
    const authenticatedRequest = vi.fn(async () => ({}));
    auth.current = { user: { id: 'u1' }, authenticatedRequest, getSessionEpoch: () => 1 };
    render(<ProductSizing chart={chart} productId="p1" colorCode="den" onChoose={vi.fn()} />);
    expect(
      await screen.findByText('Đã lưu số đo vào tài khoản. Lần sau mở bảng cỡ là có gợi ý ngay.'),
    ).toBeInTheDocument();
    expect(authenticatedRequest).toHaveBeenCalledWith(
      '/users/me/body-profile',
      expect.objectContaining({ method: 'PUT', body: { ...measurements, consent: true } }),
    );
    await waitFor(() => expect(sessionStorage.getItem(PENDING_SAVE_KEY)).toBeNull());
    expect(screen.getByLabelText('Chiều cao (cm)')).toHaveValue(165);
  });

  it.each(['lưu số đo mới', 'xoá số đo'])(
    'UC-03.5/AC9 lần lưu đầu lỗi mạng rồi khách %s: số đo cũ đang chờ không ghi đè nữa',
    async (next) => {
      sessionStorage.setItem(PENDING_SAVE_KEY, JSON.stringify({ productId: 'p1', measurements }));
      let first = true;
      const authenticatedRequest = vi.fn(async (path: string, options?: { method?: string }) => {
        if (path === '/users/me/body-profile' && options?.method === 'PUT' && first) {
          first = false;
          throw new TypeError('Failed to fetch');
        }
        return path === '/size-recommendations'
          ? { sizeCode: 'M', inStock: true, alternateSizeCode: null, explanation: 'M phù hợp.' }
          : {};
      });
      auth.current = { user: { id: 'u1' }, authenticatedRequest, getSessionEpoch: () => 1 };
      render(
        <MemoryRouter>
          <ProductSizing chart={chart} productId="p1" colorCode="den" onChoose={vi.fn()} />
        </MemoryRouter>,
      );
      expect(await screen.findByText(/Chưa lưu được số đo vào tài khoản/)).toBeInTheDocument();
      // Con y dinh luu: mo lai bang co se thu lai.
      expect(sessionStorage.getItem(PENDING_SAVE_KEY)).not.toBeNull();

      fireEvent.change(screen.getByLabelText('Chiều cao (cm)'), { target: { value: '170' } });
      fireEvent.change(screen.getByLabelText('Cân nặng (kg)'), { target: { value: '65' } });
      fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
      fireEvent.click(screen.getByRole('checkbox'));
      fireEvent.click(screen.getByRole('button', { name: 'Xem gợi ý' }));
      await screen.findByText('M phù hợp.');
      if (next === 'xoá số đo') {
        // Lan luu tay da don khoa cho; dat lai de rieng nut xoa phai tu don.
        sessionStorage.setItem(PENDING_SAVE_KEY, JSON.stringify({ productId: 'p1', measurements }));
        fireEvent.click(screen.getByRole('button', { name: /Xóa số đo/ }));
      }
      await waitFor(() => expect(sessionStorage.getItem(PENDING_SAVE_KEY)).toBeNull());
    },
  );
});
