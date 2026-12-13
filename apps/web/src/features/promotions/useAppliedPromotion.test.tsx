import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useAppliedPromotion } from './hooks/useAppliedPromotion.js';

const mockUseOptionalAuth = vi.fn();

vi.mock('@/features/account', () => ({
  useOptionalAuth: () => mockUseOptionalAuth(),
}));

function Probe() {
  const { applied } = useAppliedPromotion();
  return <div data-testid="applied">{applied ? (applied.code ?? applied.id) : 'NONE'}</div>;
}

describe('useAppliedPromotion (BUG-070)', () => {
  afterEach(() => {
    sessionStorage.clear();
    mockUseOptionalAuth.mockReset();
  });

  it('xóa ưu đãi thuộc tài khoản cũ khi tải lại về trạng thái khách (user=null, isLoading=false)', async () => {
    sessionStorage.setItem(
      'freya_applied_promotion',
      JSON.stringify({
        kind: 'VOUCHER',
        id: 'v-1',
        code: 'OLDUSER',
        name: 'Mã ưu đãi OLDUSER',
        discountAmount: '20000',
        discountType: 'FIXED_AMOUNT',
        userId: 'u-1',
      }),
    );
    mockUseOptionalAuth.mockReturnValue({ user: null, isLoading: false });

    render(<Probe />);

    expect(screen.getByTestId('applied')).toHaveTextContent('NONE');
    await waitFor(() => {
      expect(sessionStorage.getItem('freya_applied_promotion')).toBeNull();
    });
  });

  it('không vội xóa ưu đãi trong lúc AuthProvider đang khởi tạo phiên (isLoading=true)', () => {
    sessionStorage.setItem(
      'freya_applied_promotion',
      JSON.stringify({
        kind: 'VOUCHER',
        id: 'v-1',
        code: 'KEEPME',
        name: 'Mã ưu đãi KEEPME',
        discountAmount: '20000',
        discountType: 'FIXED_AMOUNT',
        userId: 'u-1',
      }),
    );
    mockUseOptionalAuth.mockReturnValue({ user: null, isLoading: true });

    render(<Probe />);

    expect(screen.getByTestId('applied')).toHaveTextContent('KEEPME');
    expect(sessionStorage.getItem('freya_applied_promotion')).not.toBeNull();
  });
});
