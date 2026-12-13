import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { type GalleryImage, ProductGallery } from './ProductGallery.js';

const IMAGES: GalleryImage[] = Array.from({ length: 4 }, (_, index) => ({
  url: `/anh-${index + 1}.jpg`,
  alt: `Ảnh mẫu ${index + 1}`,
}));

function setup(overrides: Partial<Parameters<typeof ProductGallery>[0]> = {}) {
  const onActiveChange = vi.fn();
  const onOpen = vi.fn();
  const onImageError = vi.fn();
  render(
    <ProductGallery
      images={IMAGES}
      active={0}
      onActiveChange={onActiveChange}
      failedUrls={new Set()}
      onImageError={onImageError}
      onOpen={onOpen}
      resetKey="den"
      colorName="Đen"
      emptyLabel="Chưa có ảnh."
      {...overrides}
    />,
  );
  return { onActiveChange, onOpen, onImageError };
}

describe('ProductGallery (UC-03.4)', () => {
  it('hiện mọi ảnh của màu đang chọn, bảng ảnh thu nhỏ và số đếm "Ảnh 01 / 04"', () => {
    setup();
    expect(screen.getByRole('region', { name: 'Ảnh sản phẩm, màu Đen' })).toBeInTheDocument();
    for (const image of IMAGES) {
      expect(screen.getByRole('img', { name: image.alt })).toHaveAttribute('src', image.url);
    }
    expect(screen.getAllByRole('button', { name: /^Xem ảnh/ })).toHaveLength(4);
    expect(screen.getByRole('button', { name: 'Xem ảnh 1' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByText('Ảnh 01 / 04')).toBeInTheDocument();
  });

  it('nút trước/sau đổi ảnh trong giới hạn; ở đầu và cuối nút báo tắt nhưng vẫn giữ focus được', () => {
    const first = setup();
    const previous = screen.getByRole('button', { name: 'Ảnh trước' });
    expect(previous).toHaveAttribute('aria-disabled', 'true');
    expect(previous).not.toBeDisabled();
    fireEvent.click(previous);
    expect(first.onActiveChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Ảnh tiếp theo' }));
    expect(first.onActiveChange).toHaveBeenCalledWith(1);
  });

  it('ảnh cuối: nút sau không đi tiếp; bấm ảnh thu nhỏ chọn đúng ảnh', () => {
    const { onActiveChange } = setup({ active: 3 });
    expect(screen.getByText('Ảnh 04 / 04')).toBeInTheDocument();
    const next = screen.getByRole('button', { name: 'Ảnh tiếp theo' });
    expect(next).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(next);
    expect(onActiveChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Xem ảnh 2' }));
    expect(onActiveChange).toHaveBeenCalledWith(1);
  });

  it('bàn phím trên dãy ảnh: mũi tên đổi ảnh, Home/End về đầu/cuối, Enter phóng to', () => {
    const { onActiveChange, onOpen } = setup({ active: 1 });
    const run = screen.getByRole('group', { name: /^4 ảnh/ });
    fireEvent.keyDown(run, { key: 'ArrowRight' });
    expect(onActiveChange).toHaveBeenLastCalledWith(2);
    fireEvent.keyDown(run, { key: 'ArrowLeft' });
    expect(onActiveChange).toHaveBeenLastCalledWith(0);
    fireEvent.keyDown(run, { key: 'End' });
    expect(onActiveChange).toHaveBeenLastCalledWith(3);
    fireEvent.keyDown(run, { key: 'Home' });
    expect(onActiveChange).toHaveBeenLastCalledWith(0);
    fireEvent.keyDown(run, { key: 'Enter' });
    expect(onOpen).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Phóng to ảnh' }));
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it('ảnh hỏng báo tại chỗ và không cho phóng to; lỗi tải ảnh báo về trang', () => {
    const { onImageError } = setup({ failedUrls: new Set(['/anh-1.jpg']) });
    expect(screen.getByText('Ảnh này hiện không tải được.')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Ảnh mẫu 1' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Phóng to ảnh' })).not.toBeInTheDocument();
    fireEvent.error(screen.getByRole('img', { name: 'Ảnh mẫu 2' }));
    expect(onImageError).toHaveBeenCalledWith('/anh-2.jpg');
  });

  it('một ảnh: không có bảng ảnh, nút đổi ảnh; không có ảnh thì hiện lời nhắn', () => {
    setup({ images: IMAGES.slice(0, 1), colorName: null });
    expect(screen.getByRole('region', { name: 'Ảnh sản phẩm' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Xem ảnh/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ảnh tiếp theo' })).not.toBeInTheDocument();
    setup({ images: [] });
    expect(screen.getByText('Chưa có ảnh.')).toBeInTheDocument();
  });
});
