import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { BuyBar } from './BuyBar.js';

/** jsdom khong dan trang: gia lap vi tri nut mua chinh so voi man hinh (cao 768px mac dinh). */
function placed(top: number, bottom: number) {
  const node = document.createElement('div');
  node.getClientRects = () => [{}] as unknown as DOMRectList;
  node.getBoundingClientRect = () => ({ top, bottom }) as DOMRect;
  return { current: node };
}

function setup(buy: { current: HTMLElement }, end = placed(5000, 5000)) {
  const onColor = vi.fn();
  const onSize = vi.fn();
  const onThumb = vi.fn();
  const pickSize = vi.fn();
  const view = render(
    <BuyBar
      buyRef={buy}
      endRef={end}
      name="Sơ mi mẫu"
      colorName="Đen"
      thumbUrl="/den.jpg"
      onThumb={onThumb}
      colors={[
        { code: 'den', name: 'Đen', hex: '#111111' },
        { code: 'trang', name: 'Trắng', hex: '#ffffff' },
      ]}
      color="den"
      onColor={onColor}
      priceLabel="99.000 ₫"
      listPriceLabel={null}
      hint="Chưa chọn cỡ"
      sizes={[
        { code: 'S', disabled: false },
        { code: 'M', disabled: true },
      ]}
      size={null}
      onSize={onSize}
      pickSize={pickSize}
    />,
  );
  return { ...view, onColor, onSize, onThumb, pickSize };
}

/** jsdom khong co matchMedia: gia lap be rong man hinh cho cac truy van min-width. */
function stubWidth(width: number) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: width >= Number(/min-width:\s*(\d+)px/.exec(query)?.[1] ?? 0),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.style.removeProperty('--float-offset');
});

describe('BuyBar (UC-03.4)', () => {
  it('nút mua chính còn trong màn hình thì không hiện thanh, không đặt --float-offset', () => {
    setup(placed(300, 360));
    expect(screen.queryByRole('region', { name: 'Mua nhanh' })).not.toBeInTheDocument();
    expect(document.documentElement.style.getPropertyValue('--float-offset')).toBe('');
  });

  it('nút mua chính đã cuộn khuất: hiện thanh, đổi màu và cỡ ngay trên thanh, gỡ --float-offset khi rời trang', () => {
    const { onColor, onSize, onThumb, pickSize, unmount } = setup(placed(-400, -340));
    const bar = screen.getByRole('region', { name: 'Mua nhanh' });
    expect(bar).toHaveTextContent('Sơ mi mẫu');
    expect(bar).toHaveTextContent('99.000 ₫');
    expect(bar).toHaveTextContent('Chưa chọn cỡ');
    expect(document.documentElement.style.getPropertyValue('--float-offset')).toBe('0px');

    expect(screen.getByRole('button', { name: 'Màu Đen' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Màu Đen' }));
    expect(onColor).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Màu Trắng' }));
    expect(onColor).toHaveBeenCalledWith('trang');

    expect(screen.getByRole('button', { name: 'Cỡ M' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Cỡ S' }));
    expect(onSize).toHaveBeenCalledWith('S');

    fireEvent.click(screen.getByRole('button', { name: 'Lên xem ảnh Sơ mi mẫu, màu Đen' }));
    expect(onThumb).toHaveBeenCalledTimes(1);
    // Dien thoai chua chon co: nut cua thanh ghi "Chon co" va dan toi cho chon co cua trang.
    fireEvent.click(screen.getByRole('button', { name: 'Chọn cỡ' }));
    expect(pickSize).toHaveBeenCalledTimes(1);

    unmount();
    expect(document.documentElement.style.getPropertyValue('--float-offset')).toBe('');
  });

  it('từ 768px nút của thanh ghi "Thêm vào giỏ" kể cả khi chưa chọn cỡ, bấm vẫn dẫn tới chỗ chọn cỡ', () => {
    stubWidth(1440);
    const { pickSize } = setup(placed(-400, -340));
    expect(screen.queryByRole('button', { name: 'Chọn cỡ' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thêm vào giỏ' }));
    expect(pickSize).toHaveBeenCalledTimes(1);
  });

  it('đã cuộn tới hết nội dung trang thì ẩn thanh để không đè chân trang', () => {
    setup(placed(-2000, -1940), placed(200, 200));
    expect(screen.queryByRole('region', { name: 'Mua nhanh' })).not.toBeInTheDocument();
  });
});
