import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { announceCartAdded } from '@/core';

import { CART_TOAST_MS, CartAddedToast } from './CartAddedToast.js';

const shirt = {
  name: 'Sơ mi nữ dài tay với nơ hoa',
  variantLabel: 'Trắng / M',
  imageUrl: 'https://example.test/so-mi.webp',
  quantity: 2,
};

function renderToast() {
  return render(
    <MemoryRouter>
      <CartAddedToast />
    </MemoryRouter>,
  );
}

describe('CartAddedToast: thong bao noi khi them vao gio', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('UC-05.2 chua co su kien thi khong hien gi', () => {
    renderToast();
    expect(screen.queryByTestId('cart-added-toast')).not.toBeInTheDocument();
  });

  it('UC-05.2 hien ten, phan loai, so luong va loi vao gio khi co mon vua them', () => {
    renderToast();
    act(() => announceCartAdded(shirt));
    const toast = screen.getByTestId('cart-added-toast');
    expect(toast).toHaveTextContent('Đã thêm vào giỏ');
    expect(toast).toHaveTextContent('Sơ mi nữ dài tay với nơ hoa');
    expect(toast).toHaveTextContent('Trắng / M · SL 2');
    expect(screen.getByRole('link', { name: 'Xem giỏ hàng' })).toHaveAttribute('href', '/gio-hang');
    // Dong doc cho trinh doc man hinh nam canh nut mua; thong bao noi khong doc lai.
    expect(toast).not.toHaveAttribute('role');
  });

  it('UC-05.2 so luong 1 thi khong ghi SL', () => {
    renderToast();
    act(() => announceCartAdded({ ...shirt, quantity: 1 }));
    expect(screen.getByTestId('cart-added-toast')).not.toHaveTextContent('SL');
  });

  it('UC-05.2 tu an sau thoi gian quy dinh, re chuot vao thi dung dem', () => {
    renderToast();
    act(() => announceCartAdded(shirt));
    const toast = screen.getByTestId('cart-added-toast');
    fireEvent.mouseEnter(toast);
    act(() => vi.advanceTimersByTime(CART_TOAST_MS + 500));
    expect(screen.getByTestId('cart-added-toast')).toBeInTheDocument();
    fireEvent.mouseLeave(toast);
    act(() => vi.advanceTimersByTime(CART_TOAST_MS + 10));
    expect(screen.queryByTestId('cart-added-toast')).not.toBeInTheDocument();
  });

  it('UC-05.2 nut dong va phim Esc an thong bao', () => {
    renderToast();
    act(() => announceCartAdded(shirt));
    fireEvent.click(screen.getByRole('button', { name: 'Đóng thông báo giỏ hàng' }));
    expect(screen.queryByTestId('cart-added-toast')).not.toBeInTheDocument();

    act(() => announceCartAdded(shirt));
    fireEvent.keyDown(screen.getByTestId('cart-added-toast'), { key: 'Escape' });
    expect(screen.queryByTestId('cart-added-toast')).not.toBeInTheDocument();
  });

  it('UC-05.2 them mon thu hai thi thay noi dung moi', () => {
    renderToast();
    act(() => announceCartAdded(shirt));
    act(() =>
      announceCartAdded({
        name: 'Quần âu nữ',
        variantLabel: 'Đen / S',
        imageUrl: null,
        quantity: 1,
      }),
    );
    expect(screen.getByTestId('cart-added-toast')).toHaveTextContent('Quần âu nữ');
    expect(screen.getByTestId('cart-added-toast')).not.toHaveTextContent('Sơ mi');
  });
});
