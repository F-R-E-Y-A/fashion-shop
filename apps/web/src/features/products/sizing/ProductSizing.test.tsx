import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { GUEST_MEASUREMENTS_KEY } from './FindMySize.js';
import { ProductSizing } from './ProductSizing.js';
import type { SizeChart } from './sizing.types.js';

const chart: SizeChart = {
  id: 'chart',
  name: 'Áo thun regular',
  fit: 'REGULAR',
  note: 'Số đo tham khảo.',
  sizes: [{ id: 'm', code: 'M', system: 'ALPHA', sortOrder: 1 }],
  measurements: [
    {
      code: 'HEIGHT',
      name: 'Chiều cao',
      kind: 'BODY',
      unit: 'cm',
      howToMeasure: 'Bỏ giày trước khi đo.',
      sortOrder: 1,
    },
    {
      code: 'LENGTH',
      name: 'Dài áo',
      kind: 'GARMENT',
      unit: 'cm',
      howToMeasure: 'Đo từ vai.',
      sortOrder: 2,
    },
  ],
  entries: [
    { sizeId: 'm', measurementCode: 'HEIGHT', minValue: 160, maxValue: 170 },
    { sizeId: 'm', measurementCode: 'LENGTH', minValue: 60, maxValue: 60 },
  ],
};

describe('ProductSizing', () => {
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal = function () {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function () {
      this.removeAttribute('open');
    };
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.removeItem(GUEST_MEASUREMENTS_KEY);
  });

  it('UC-03.5/AC7 mở ngăn kéo, chuyển ba tab bằng chuột và bàn phím rồi đóng', () => {
    render(<ProductSizing chart={chart} productId="product" colorCode="den" onChoose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Bảng cỡ' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Bảng cỡ' }));
    const body = dialog.getByRole('tab', { name: 'Số đo cơ thể' });
    expect(body).toHaveAttribute('aria-selected', 'true');
    expect(dialog.getByRole('cell', { name: '160–170' })).toBeVisible();
    fireEvent.keyDown(body, { key: 'ArrowRight' });
    expect(dialog.getByRole('cell', { name: '60' })).toBeVisible();
    fireEvent.click(dialog.getByRole('tab', { name: 'Cách đo' }));
    expect(dialog.getByText('Bỏ giày trước khi đo.')).toBeVisible();
    fireEvent.click(dialog.getByRole('button', { name: 'Đóng ngăn kéo' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('UC-03.5/AC7 tìm cỡ hai bước, lưu số đo khách khi chọn và dùng cỡ gợi ý', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        sizeCode: 'M',
        inStock: true,
        alternateSizeCode: null,
        explanation: 'M phù hợp với số đo.',
      }),
    }));
    const choose = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(<ProductSizing chart={chart} productId="product" colorCode="den" onChoose={choose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Tìm cỡ của tôi' }));
    fireEvent.change(screen.getByLabelText('Chiều cao (cm)'), { target: { value: '165' } });
    fireEvent.change(screen.getByLabelText('Cân nặng (kg)'), { target: { value: '60' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    fireEvent.click(screen.getByLabelText('Rộng'));
    fireEvent.click(screen.getByLabelText('Nhớ số đo trên thiết bị này.'));
    fireEvent.click(screen.getByRole('button', { name: 'Xem gợi ý' }));
    const pick = await screen.findByRole('button', { name: 'Chọn cỡ M' });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/size-recommendations'),
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"fitPreference":"LOOSE"'),
      }),
    );
    expect(JSON.parse(localStorage.getItem(GUEST_MEASUREMENTS_KEY) ?? '{}')).toMatchObject({
      heightCm: 165,
      weightKg: 60,
      fitPreference: 'LOOSE',
    });
    fireEvent.click(pick);
    expect(choose).toHaveBeenCalledWith('M');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Gợi ý: M' })).toHaveFocus());
  });
});
