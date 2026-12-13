import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { promotionKeys } from './api/promotions.api.js';
import { BestPromotionBanner } from './components/BestPromotionBanner.js';
import { PromotionField } from './components/PromotionField.js';
import { VoucherModal } from './components/VoucherModal.js';
import {
  clearAppliedPromotion,
  clearAppliedPromotionForOtherUser,
} from './hooks/useAppliedPromotion.js';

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
  sessionStorage.clear();
  localStorage.clear();
});

const voucher = {
  id: 'v-1',
  code: 'FREYA10',
  status: 'ACTIVE',
  discountType: 'PERCENTAGE',
  discountValue: '10',
  maxDiscountAmount: '50000',
  minOrderAmount: '200000',
  usageLimit: 100,
  perUserLimit: 1,
  usageCount: 5,
  startsAt: null,
  endsAt: '2026-12-31T23:59:59.000Z',
} as const;

const application = {
  valid: true,
  code: voucher.code,
  voucherId: voucher.id,
  discountType: voucher.discountType,
  discountValue: voucher.discountValue,
  discountAmount: '30000',
  finalAmount: '270000',
  minOrderAmount: voucher.minOrderAmount,
  maxDiscountAmount: voucher.maxDiscountAmount,
};
const eligible = {
  voucher,
  eligible: true,
  reasonCode: null,
  message: 'Áp dụng thành công',
  missingAmount: null,
  discountAmount: application.discountAmount,
  application,
};
const ineligible = {
  voucher: { ...voucher, id: 'v-2', code: 'VIP50K' },
  eligible: false,
  reasonCode: 'MIN_ORDER',
  message: 'Chưa đạt đơn tối thiểu',
  missingAmount: '200000',
  discountAmount: '0',
  application: null,
};
const modal = {
  open: true,
  onClose: vi.fn(),
  offers: [eligible, ineligible],
  pending: false,
  unavailable: false,
  checkCode: vi.fn(),
  onSelectVoucher: vi.fn(),
};
function wrapper(client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>
      <MemoryRouter>{children}</MemoryRouter>
    </QueryClientProvider>
  );
}

describe('PH-10 Khuyến mãi & Voucher UI (UC-07.2, UC-10.1)', () => {
  it('UC-07.2/AC4 hiện tiền giảm, lý do và số tiền mua thêm từ báo giá', async () => {
    render(<VoucherModal {...modal} />);
    expect(await screen.findByText('FREYA10')).toBeInTheDocument();
    expect(screen.getByText('Chưa đạt đơn tối thiểu')).toBeInTheDocument();
    expect(screen.getByText(/Mua thêm 200\.000/u)).toBeInTheDocument();
    expect(screen.getByText(/Tiết kiệm 30\.000/u)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Áp dụng mã VIP50K' })).toBeDisabled();
    expect(screen.getAllByText(/HSD/u)).toHaveLength(2);
  });

  it('UC-07.2/AC4 kiểm tra mã nhập tay qua cùng báo giá và báo lý do khi bị từ chối', async () => {
    const checkCode = vi.fn().mockResolvedValueOnce(ineligible).mockResolvedValueOnce(eligible);
    const onSelectVoucher = vi.fn();
    const user = userEvent.setup();
    render(<VoucherModal {...modal} checkCode={checkCode} onSelectVoucher={onSelectVoucher} />);
    const input = await screen.findByRole('textbox', { name: 'Nhập mã giảm giá' });
    await user.type(input, 'vip50k');
    await user.click(screen.getByRole('button', { name: 'Áp dụng mã vừa nhập' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(ineligible.message);
    await user.click(screen.getByRole('button', { name: 'Áp dụng mã FREYA10' }));
    await waitFor(() => expect(onSelectVoucher).toHaveBeenCalledWith(application));
    expect(checkCode).toHaveBeenLastCalledWith('FREYA10', expect.any(AbortSignal));
  });
  it('BestPromotionBanner tự động hiển thị gợi ý tốt nhất và áp dụng 1-chạm', async () => {
    const request = vi.fn(async (url: string) => {
      if (url.includes('/promotions/evaluate')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            subtotal: '600000',
            applicablePromotions: [
              {
                promotionId: 'p-autumn',
                name: 'Thu Vàng Freya 2026',
                discountType: 'PERCENTAGE',
                discountAmount: '90000',
                finalAmount: '510000',
              },
            ],
            bestPromotion: {
              promotionId: 'p-autumn',
              name: 'Thu Vàng Freya 2026',
              discountType: 'PERCENTAGE',
              discountAmount: '90000',
              finalAmount: '510000',
            },
          }),
        } as Response;
      }
      return { ok: true, status: 200, json: async () => ({}) } as Response;
    });
    vi.stubGlobal('fetch', request);

    const onApply = vi.fn();
    const user = userEvent.setup();

    render(<BestPromotionBanner subtotal="600000" itemCount={2} onApplyBest={onApply} />, {
      wrapper: wrapper(),
    });

    expect(await screen.findByText(/Gợi ý ưu đãi tốt nhất cho giỏ hàng/)).toBeInTheDocument();
    expect(screen.getByText(/Thu Vàng Freya 2026/)).toBeInTheDocument();

    const applyBtn = screen.getByRole('button', { name: /Áp dụng ưu đãi/ });
    await user.click(applyBtn);

    expect(onApply).toHaveBeenCalledWith(
      expect.objectContaining({
        promotionId: 'p-autumn',
        discountAmount: '90000',
      }),
    );
  });

  it('UC-07.2/AC6 cho đổi mã và quay lại tự chọn ưu đãi', async () => {
    const onReset = vi.fn();
    const user = userEvent.setup();
    render(
      <PromotionField
        {...modal}
        voucher={application}
        manual
        onChoose={vi.fn()}
        onReset={onReset}
      />,
    );
    expect(screen.getByRole('textbox', { name: 'Khuyến mãi' })).toHaveValue('FREYA10');
    await user.click(screen.getByRole('button', { name: 'Đổi mã ưu đãi' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Đóng hộp thoại' }));
    await user.click(screen.getByRole('button', { name: 'Tự chọn ưu đãi tốt nhất' }));
    expect(onReset).toHaveBeenCalledOnce();
  });

  it('BUG-070: promotionKeys.evaluate tách theo actor/epoch và clearAppliedPromotion xóa phiên khác', () => {
    expect(promotionKeys.evaluate('500000', 2, 'sig', 'u-1', 1)).not.toEqual(
      promotionKeys.evaluate('500000', 2, 'sig', 'u-2', 1),
    );
    expect(promotionKeys.evaluate('500000', 2, 'sig', 'u-1', 1)).not.toEqual(
      promotionKeys.evaluate('500000', 2, 'sig', 'u-1', 2),
    );

    sessionStorage.setItem(
      'freya_applied_promotion',
      JSON.stringify({ kind: 'VOUCHER', id: 'v1', code: 'A', userId: 'u-1' }),
    );
    clearAppliedPromotionForOtherUser('u-1');
    expect(sessionStorage.getItem('freya_applied_promotion')).not.toBeNull();

    clearAppliedPromotionForOtherUser('u-2');
    expect(sessionStorage.getItem('freya_applied_promotion')).toBeNull();

    sessionStorage.setItem(
      'freya_applied_promotion',
      JSON.stringify({ kind: 'VOUCHER', id: 'v1', code: 'A', userId: 'u-1' }),
    );
    clearAppliedPromotion();
    expect(sessionStorage.getItem('freya_applied_promotion')).toBeNull();
  });
});
