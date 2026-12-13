import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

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
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.removeItem(GUEST_MEASUREMENTS_KEY);
  });

  it('UC-03.5/AC7 bảng cỡ và ô nhập số đo nằm chung một khối, chuyển ba tab bằng chuột và bàn phím', () => {
    render(<ProductSizing chart={chart} productId="product" colorCode="den" onChoose={vi.fn()} />);
    // Khong con hai nut mo ngan keo rieng: bang co va o nhap so do hien ngay.
    expect(screen.queryByRole('button', { name: 'Bảng cỡ' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tìm cỡ của tôi' })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Chiều cao (cm)')).toBeVisible();
    const body = screen.getByRole('tab', { name: 'Số đo cơ thể' });
    expect(body).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('cell', { name: '160–170' })).toBeVisible();
    fireEvent.keyDown(body, { key: 'ArrowRight' });
    expect(screen.getByRole('cell', { name: '60' })).toBeVisible();
    fireEvent.click(screen.getByRole('tab', { name: 'Cách đo' }));
    expect(screen.getByText('Bỏ giày trước khi đo.')).toBeVisible();
  });

  it('UC-03.5/AC7 tìm cỡ hai bước, lưu số đo khách khi chọn; cỡ gợi ý sáng lên trong bảng và chọn được', async () => {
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
    expect(screen.queryByText('Gợi ý')).not.toBeInTheDocument();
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
    // Hang co M trong bang (ca tab so do co the lan san pham) mang nhan "Goi y".
    const suggestedRow = screen.getByRole('cell', { name: '160–170' }).closest('tr');
    expect(suggestedRow).toHaveAttribute('data-suggested', 'true');
    expect(within(suggestedRow as HTMLElement).getByText('Gợi ý')).toBeInTheDocument();
    fireEvent.click(pick);
    expect(choose).toHaveBeenCalledWith('M');
  });

  it('UC-03.5/AC7 thanh keo chieu cao, can nang dong bo o nhap so; goi y sau 300 ms ke tu lan keo cuoi va huy yeu cau cu', async () => {
    vi.useFakeTimers();
    try {
      const signals: AbortSignal[] = [];
      const bodies: string[] = [];
      const answers: Array<(value: Response) => void> = [];
      const fetchMock = vi.fn(
        (_url: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((resolve, reject) => {
            const signal = init?.signal as AbortSignal;
            signals.push(signal);
            bodies.push(String(init?.body));
            answers.push(resolve);
            signal.addEventListener('abort', () => reject(signal.reason as Error), { once: true });
          }),
      );
      vi.stubGlobal('fetch', fetchMock);
      render(
        <ProductSizing chart={chart} productId="product" colorCode="den" onChoose={vi.fn()} />,
      );
      const height = screen.getByRole('slider', { name: 'Kéo chọn chiều cao' });
      const weight = screen.getByRole('slider', { name: 'Kéo chọn cân nặng' });
      expect(height).toHaveAttribute('min', '140');
      expect(height).toHaveAttribute('max', '195');
      expect(weight).toHaveAttribute('min', '38');
      expect(weight).toHaveAttribute('max', '110');
      expect(height).toHaveAttribute('aria-valuetext', 'Chưa nhập');

      // Keo can nang: o nhap so theo ngay; chua co chieu cao thi chua goi.
      fireEvent.change(weight, { target: { value: '60' } });
      expect(screen.getByLabelText('Cân nặng (kg)')).toHaveValue(60);
      expect(weight).toHaveAttribute('aria-valuetext', '60 kg');
      await act(() => vi.advanceTimersByTimeAsync(400));
      expect(fetchMock).not.toHaveBeenCalled();

      // Keo lien tuc: chi goi mot lan, 300 ms sau lan keo cuoi.
      fireEvent.change(height, { target: { value: '150' } });
      await act(() => vi.advanceTimersByTimeAsync(200));
      fireEvent.change(height, { target: { value: '165' } });
      await act(() => vi.advanceTimersByTimeAsync(299));
      expect(fetchMock).not.toHaveBeenCalled();
      await act(() => vi.advanceTimersByTimeAsync(1));
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock.mock.calls[0]?.[0]).toEqual(
        expect.stringContaining('/size-recommendations'),
      );
      expect(JSON.parse(bodies[0] ?? '{}')).toMatchObject({
        productId: 'product',
        colorCode: 'den',
        measurements: { heightCm: 165, weightKg: 60, fitPreference: 'REGULAR' },
      });

      // Keo tiep khi yeu cau cu chua ve: huy yeu cau cu, goi lai voi so moi.
      fireEvent.change(height, { target: { value: '168' } });
      expect(signals[0]?.aborted).toBe(true);
      expect(screen.getByLabelText('Chiều cao (cm)')).toHaveValue(168);
      await act(() => vi.advanceTimersByTimeAsync(300));
      expect(fetchMock).toHaveBeenCalledTimes(2);
      await act(async () => {
        answers[1]?.({
          ok: true,
          status: 200,
          json: async () => ({
            sizeCode: 'M',
            inStock: true,
            alternateSizeCode: null,
            explanation: 'M · vừa chiều cao.',
          }),
        } as Response);
        await vi.advanceTimersByTimeAsync(0);
      });
      const row = screen.getByRole('cell', { name: '160–170' }).closest('tr');
      expect(row).toHaveAttribute('data-suggested', 'true');
      expect(screen.getByText('M · vừa chiều cao.')).toBeInTheDocument();
      // Chua luu ho so khi chi keo thanh.
      expect(localStorage.getItem(GUEST_MEASUREMENTS_KEY)).toBeNull();

      // Go tay o nhap so: thanh keo theo, goi y tam bo di cho toi lan keo sau.
      fireEvent.change(screen.getByLabelText('Chiều cao (cm)'), { target: { value: '172' } });
      expect((height as HTMLInputElement).value).toBe('172');
      expect(height).toHaveAttribute('aria-valuetext', '172 cm');
      expect(row).not.toHaveAttribute('data-suggested');
    } finally {
      vi.useRealTimers();
    }
  });
});
