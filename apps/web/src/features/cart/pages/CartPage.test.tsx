import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { saveCartMergeNotice } from '@/core';
import type { CartOffers, CartVoucherOffer } from '@/features/promotions';
import { DEFAULT_PUBLIC_SHOP_SETTINGS, settingsKeys } from '@/features/settings';

import { type Cart, cartKeys } from '../api/cart.api.js';
import { CartPage } from './CartPage.js';

function fixture(): Cart {
  return {
    cartId: 'cart',
    itemCount: 2,
    selectedItemCount: 2,
    total: '898000.00',
    discountAmount: '0.00',
    items: [
      {
        variantId: 'v1',
        productId: 'p1',
        productSlug: 'ao-thu',
        name: 'Áo thử',
        variantLabel: 'M / Đen',
        imageUrl: null,
        price: '449000',
        quantity: 2,
        subtotal: '898000.00',
        isActive: true,
        availableQuantity: 10,
        availability: 'AVAILABLE',
        isSelected: true,
        canCheckout: true,
      },
    ],
  };
}

beforeAll(() => {
  const proto = HTMLDialogElement.prototype as HTMLDialogElement & { showModal(): void };
  if (typeof proto.showModal === 'function') return;
  proto.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  proto.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

const removedOffer = {
  eligible: false,
  reasonCode: 'MIN_ORDER',
  message: 'Đơn hàng chưa đạt giá trị tối thiểu',
  missingAmount: '500000',
  application: null,
  discountAmount: '0',
};

function offer(code: string, discountAmount: string): CartVoucherOffer {
  const voucher = {
    code,
    id: code,
    status: 'ACTIVE' as const,
    discountType: 'FIXED_AMOUNT' as const,
    discountValue: discountAmount,
    minOrderAmount: '500000',
    maxDiscountAmount: null,
    perUserLimit: null,
    usageLimit: null,
    usageCount: 0,
    startsAt: null,
    endsAt: null,
  };
  return {
    voucher,
    eligible: true,
    discountAmount,
    reasonCode: null,
    missingAmount: null,
    message: 'Áp dụng mã thành công',
    application: {
      valid: true,
      code,
      voucherId: code,
      discountType: voucher.discountType,
      discountValue: discountAmount,
      discountAmount,
      finalAmount: String(898000 - Number(discountAmount)),
      minOrderAmount: voucher.minOrderAmount,
      maxDiscountAmount: null,
    },
  };
}

/** Than tra loi cua POST /promotions/vouchers/available khop dong dang chon cua gio. */
function offersResponse(cart: Cart, extra: Partial<CartOffers> = {}): Response {
  const selectionKey = cart.items
    .filter((item) => item.isSelected && item.canCheckout)
    .map((item) => `${item.variantId}:${item.quantity}:${item.price}`)
    .sort()
    .join('|');
  return new Response(
    JSON.stringify({
      cartId: cart.cartId,
      selectionKey,
      subtotal: cart.total,
      offers: [],
      automaticPromotion: null,
      requestedVoucher: null,
      ...extra,
    }),
  );
}

function setup(
  initial: Cart,
  describeOffers: (cart: Cart, code?: string) => Partial<CartOffers> = () => ({}),
  initialEntry: string | { pathname: string; state?: unknown } = '/gio-hang',
) {
  let cart = initial;
  const request = vi.fn(async (url: string, options: RequestInit) => {
    // Goi y mua them (khoi phu duoi danh sach): cac bai nay khong kiem no nen tra rong.
    if (url.includes('/cart/suggestions')) return new Response('[]');
    if (url.endsWith('/promotions/vouchers/available')) {
      const { code } = JSON.parse(options.body as string) as { code?: string };
      return offersResponse(cart, describeOffers(cart, code));
    }
    if (options.method === 'DELETE' && url.endsWith('/cart')) {
      cart = {
        ...cart,
        items: [],
        itemCount: 0,
        selectedItemCount: 0,
        total: '0.00',
      };
      return { ok: true, status: 200, json: async () => ({ ok: true }) } as Response;
    }
    if (options.method === 'PATCH' || url.endsWith('/cart/items/remove')) {
      const body = JSON.parse(options.body as string) as {
        isSelected?: boolean;
        variantIds?: string[];
        acknowledgePrice?: string;
      };
      const items = cart.items
        .filter((item) => !body.variantIds?.includes(item.variantId))
        .map((item) => {
          if (url.endsWith('/cart/selection'))
            return { ...item, isSelected: item.canCheckout && !!body.isSelected };
          if (!url.endsWith(`/cart/items/${item.variantId}`)) return item;
          if (body.acknowledgePrice)
            return { ...item, previousPrice: undefined, priceChange: undefined };
          return { ...item, isSelected: body.isSelected ?? item.isSelected };
        });
      const selected = items.filter((item) => item.isSelected && item.canCheckout);
      cart = {
        ...cart,
        total: selected.reduce((sum, item) => sum + Number(item.subtotal), 0).toFixed(2),
        selectedItemCount: selected.reduce((sum, item) => sum + item.quantity, 0),
        items,
      };
    }
    return { ok: true, status: 200, json: async () => cart } as Response;
  });
  vi.stubGlobal('fetch', request);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <CartPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return {
    client,
    request,
    setCart: (next: Cart) => {
      cart = next;
    },
  };
}

describe('PH-11 Cart storefront', () => {
  it('cho bỏ chọn dòng thiếu dữ liệu kho đang được chọn, không bắt xóa khỏi giỏ', async () => {
    const cart = fixture();
    cart.items[0] = {
      ...cart.items[0]!,
      availability: 'UNKNOWN',
      availableQuantity: null,
      canCheckout: false,
    };
    cart.total = '0.00';
    cart.selectedItemCount = 0;
    setup(cart);
    const checkbox = await screen.findByRole('checkbox', { name: 'Chọn Áo thử' });
    expect(checkbox).toBeChecked();
    expect(checkbox).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Tiến hành đặt hàng' })).toBeDisabled();
    fireEvent.click(checkbox);
    await waitFor(() => expect(checkbox).not.toBeChecked());
    expect(checkbox).toBeDisabled();
    expect(screen.getByText('Áo thử')).toBeInTheDocument();
  });
  it('chon tung dong, cap nhat tong tien, khuyen mai de trong va discount 0', async () => {
    setup(fixture());
    const select = await screen.findByRole('checkbox', { name: 'Chọn Áo thử' });
    expect(select).toBeChecked();
    const promo = screen.getByRole('textbox', { name: 'Khuyến mãi' });
    expect(promo).toHaveValue('');
    // Bam thang vao o khi chua co ma van mo bang chon ma.
    fireEvent.click(promo);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Đóng hộp thoại' }));
    fireEvent.click(select);
    await waitFor(() => expect(select).not.toBeChecked());
    expect(screen.getByText('Tạm tính · 0 sản phẩm đã chọn')).toBeInTheDocument();
  });

  it('het hang giu ten va quantity, khong cho chon; co hang lai van chua chon', async () => {
    const cart = fixture();
    cart.items[0] = {
      ...cart.items[0]!,
      availability: 'OUT_OF_STOCK',
      availableQuantity: 0,
      isSelected: false,
      canCheckout: false,
    };
    cart.total = '0.00';
    cart.selectedItemCount = 0;
    const view = setup(cart);
    expect(
      await screen.findByText('Hết hàng — sản phẩm được giữ lại trong giỏ.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Số lượng Áo thử')).toHaveTextContent('2');
    expect(screen.getByRole('checkbox')).toBeDisabled();
    const restocked = fixture();
    restocked.items[0]!.isSelected = false;
    restocked.total = '0.00';
    restocked.selectedItemCount = 0;
    view.setCart(restocked);
    await act(async () => {
      await view.client.invalidateQueries({ queryKey: cartKeys.all });
    });
    await waitFor(() => expect(screen.getByRole('checkbox')).toBeEnabled());
    expect(screen.getByRole('checkbox')).not.toBeChecked();
  });

  it('UC-07.2/AC6 tự áp mã tốt nhất và mang mã sang checkout', async () => {
    const best = offer('BEST80', '80000');
    const backup = offer('BACKUP50', '50000');
    setup(fixture(), () => ({
      offers: [best, backup],
      automaticPromotion: {
        promotionId: 'promo',
        name: 'Giảm tự động',
        discountType: 'FIXED_AMOUNT',
        discountAmount: '60000',
        finalAmount: '838000',
      },
    }));
    expect(await screen.findByText(/Đã áp mã BEST80, tiết kiệm 80\.000/u)).toBeInTheDocument();
    const checkout = screen.getByRole('button', { name: 'Tiến hành đặt hàng' });
    await waitFor(() => expect(checkout).toBeEnabled());
    fireEvent.click(checkout);
    expect(JSON.parse(sessionStorage.getItem('freya_applied_promotion')!)).toMatchObject({
      kind: 'VOUCHER',
      code: 'BEST80',
      automatic: true,
    });
  });

  it('UC-07.2/AC8 hiện gợi ý mua thêm để giảm nhiều hơn ở tóm tắt giỏ', async () => {
    setup(fixture(), () => ({
      offers: [offer('NOW30', '30000')],
      nextOffer: { code: 'GAN40K', missingAmount: '30000', discountAmount: '40000' },
    }));
    const summary = await screen.findByRole('complementary', { name: 'Tóm tắt giỏ hàng' });
    expect(
      await within(summary).findByText(/Mua thêm 30\.000.* để giảm 40\.000.* với mã GAN40K/u),
    ).toBeInTheDocument();
  });

  it('UC-07.2/AC8 không có gợi ý thì không hiện dòng mua thêm', async () => {
    setup(fixture(), () => ({ offers: [offer('NOW30', '30000')], nextOffer: null }));
    expect(await screen.findByText(/Đã áp mã NOW30/u)).toBeInTheDocument();
    expect(screen.queryByText(/Mua thêm/u)).not.toBeInTheDocument();
  });

  it('thanh miễn phí giao chỉ đọc ngưỡng đã nạp, so với tạm tính sau ưu đãi và không gọi thêm API', async () => {
    const view = setup(fixture(), () => ({ offers: [offer('NOW30', '30000')] }));
    const summary = await screen.findByRole('complementary', { name: 'Tóm tắt giỏ hàng' });
    expect(await within(summary).findByText(/Đã áp mã NOW30/u)).toBeInTheDocument();
    // Chua co cai dat trong bo nho dem: khong doan nguong, khong ve thanh.
    expect(within(summary).queryByRole('progressbar')).not.toBeInTheDocument();
    act(() => {
      view.client.setQueryData(settingsKeys.public(), {
        ...DEFAULT_PUBLIC_SHOP_SETTINGS,
        freeShipThreshold: '1000000.00',
      });
    });
    // 898.000 - 30.000 = 868.000 sau ưu đãi, còn thiếu 132.000 tới 1.000.000.
    expect(await within(summary).findByText(/132\.000/u)).toBeInTheDocument();
    expect(within(summary).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '87');
    // ADR-238 quyen loi 1: khach thay muc freeship thanh vien kem link dang nhap.
    expect(within(summary).getByRole('link', { name: 'Đăng nhập' })).toBeInTheDocument();
    expect(within(summary).getByText(/miễn phí giao hàng từ/u)).toHaveTextContent(/350\.000/u);
    // Nguong thanh vien 0: moi don deu mien phi, khong viet "tu 0 ₫".
    act(() => {
      view.client.setQueryData(settingsKeys.public(), {
        ...DEFAULT_PUBLIC_SHOP_SETTINGS,
        freeShipThreshold: '1000000.00',
        memberFreeShipThreshold: '0.00',
      });
    });
    expect(await within(summary).findByText(/miễn phí giao hàng mọi đơn/u)).toBeInTheDocument();
    expect(within(summary).queryByText(/từ 0/u)).not.toBeInTheDocument();
    expect(view.request.mock.calls.some(([url]) => String(url).includes('/settings'))).toBe(false);
  });

  it('khách chưa đăng nhập được báo mã cần đăng nhập và tiền hàng khi không có mã', async () => {
    const best = offer('BEST80', '80000');
    setup(fixture(), () => ({ offers: [best], requestedVoucher: null }));
    expect(await screen.findByText(/Đã áp mã BEST80/u)).toBeInTheDocument();
    const note = screen.getByRole('note');
    expect(note).toHaveTextContent('Mã giảm giá cần đăng nhập');
    expect(note).toHaveTextContent(/tiền hàng là 898\.000/u);
    expect(within(note).getByRole('link', { name: 'đăng nhập' })).toHaveAttribute('href', '/login');
  });

  it('UC-07.2/AC7 giữ mã chọn tay rồi gỡ và báo lý do khi thay món làm mất điều kiện', async () => {
    const manual = offer('MANUAL50', '50000');
    const best = offer('BEST80', '80000');
    sessionStorage.setItem(
      'freya_applied_promotion',
      JSON.stringify({
        kind: 'VOUCHER',
        id: manual.voucher.id,
        code: manual.voucher.code,
        cartId: 'cart',
      }),
    );
    const view = setup(fixture(), (cart, code) => {
      const allowed = cart.items.some((item) => item.variantId === 'v1' && item.isSelected);
      const manualOffer = allowed ? manual : { ...manual, ...removedOffer };
      return {
        offers: [best, manualOffer],
        requestedVoucher: code === manual.voucher.code ? manualOffer : null,
      };
    });
    expect(await screen.findByText(/Đã áp mã MANUAL50/u)).toBeInTheDocument();

    const next = fixture();
    next.items[0] = { ...next.items[0]!, variantId: 'v2', name: 'Áo cùng giá' };
    view.setCart(next);
    await act(async () => {
      await view.client.invalidateQueries({ queryKey: cartKeys.all });
    });
    expect(await screen.findByText(/Đã gỡ mã MANUAL50/u)).toHaveTextContent(removedOffer.message);
    expect(await screen.findByText(/Đã áp mã BEST80/u)).toBeInTheDocument();
    expect(sessionStorage.getItem('freya_applied_promotion')).toBeNull();
  });

  it('UC-05.1/AC3 UC-05.3/AC3 chọn và xóa nhiều món; món tăng giá vẫn chọn được và có cảnh báo', async () => {
    const cart = fixture();
    cart.items[0]!.isSelected = false;
    cart.items.push(
      { ...cart.items[0]!, variantId: 'v2', name: 'Món thứ hai' },
      {
        ...cart.items[0]!,
        variantId: 'v3',
        name: 'Món đổi giá',
        previousPrice: '399000',
        priceChange: 'UP',
      },
    );
    cart.selectedItemCount = 0;
    cart.total = '0.00';
    const view = setup(cart);
    expect(await screen.findByText(/Giá tăng từ 399\.000.*lên 449\.000/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Món chưa thể mua' })).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Chọn Món đổi giá' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Chọn tất cả' }));
    await waitFor(() =>
      expect(screen.getByRole('checkbox', { name: 'Chọn Áo thử' })).toBeChecked(),
    );
    expect(screen.getByRole('checkbox', { name: 'Chọn Món thứ hai' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Chọn Món đổi giá' })).toBeChecked();

    const ack = screen.getByRole('button', { name: 'Đã hiểu' });
    await waitFor(() => expect(ack).toBeEnabled());
    fireEvent.click(ack);
    await waitFor(() => expect(screen.queryByText(/Giá tăng từ/)).not.toBeInTheDocument());
    expect(screen.getByRole('checkbox', { name: 'Chọn Món đổi giá' })).toBeChecked();

    const remove = screen.getByRole('button', { name: 'Xóa các món đã chọn' });
    await waitFor(() => expect(remove).toBeEnabled());
    fireEvent.click(remove);
    await waitFor(() => expect(screen.queryByText('Áo thử')).not.toBeInTheDocument());
    const request = view.request.mock.calls.find(([url]) => url.endsWith('/cart/items/remove'));
    expect(JSON.parse(request?.[1].body as string)).toEqual({ variantIds: ['v1', 'v2', 'v3'] });
  });

  it('ADR-225 món giảm giá hiện nhãn giảm, không bị bỏ chọn', async () => {
    const cart = fixture();
    cart.items[0] = { ...cart.items[0]!, previousPrice: '499000', priceChange: 'DOWN' };
    setup(cart);
    expect(await screen.findByText(/Vừa giảm từ 499\.000.*còn 449\.000/)).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Chọn Áo thử' })).toBeEnabled();
  });

  it('UC-07.2/AC7 báo giá bị hủy được tải lại và gỡ mã hết hạn', async () => {
    const expired = offer('EXPIRED50', '50000');
    sessionStorage.setItem(
      'freya_applied_promotion',
      JSON.stringify({
        kind: 'VOUCHER',
        id: expired.voucher.id,
        code: expired.voucher.code,
      }),
    );
    const cart = fixture();
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/cart/suggestions')) return new Response('[]');
      if (!url.endsWith('/promotions/vouchers/available'))
        return new Response(JSON.stringify(cart));
      const first =
        fetchMock.mock.calls.filter(([path]) => path.endsWith('/promotions/vouchers/available'))
          .length === 1;
      if (first) {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          );
        });
      }
      return new Response(
        JSON.stringify({
          cartId: cart.cartId,
          selectionKey: 'v1:2:449000',
          subtotal: cart.total,
          offers: [],
          automaticPromotion: null,
          requestedVoucher: { ...removedOffer, reasonCode: 'EXPIRED', message: 'Mã đã hết hạn' },
        }),
      );
    });
    vi.stubGlobal('fetch', fetchMock);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <CartPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const key = cartKeys.offers(cart.cartId, 'v1:2:449000', expired.voucher.code);
    await waitFor(() => expect(client.getQueryState(key)?.fetchStatus).toBe('fetching'));
    await act(async () => {
      await client.cancelQueries({ queryKey: key });
      await client.invalidateQueries({ queryKey: key });
    });
    expect(await screen.findByText(/Đã gỡ mã EXPIRED50. Mã đã hết hạn/u)).toBeInTheDocument();
    expect(sessionStorage.getItem('freya_applied_promotion')).toBeNull();
  });
});

describe('ADR-115 giỏ hàng khi lỗi đường truyền', () => {
  function renderCart(request: (url: string, options: RequestInit) => Promise<Response>) {
    // Trang gio goi them uu dai (dot 1). Cac bai nay chi gay loi o gio, nen uu dai luon tra
    // rong va dung: neu khong, loi uu dai sinh them mot alert va che mat dieu dang kiem.
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, options: RequestInit) =>
        url.endsWith('/promotions/vouchers/available')
          ? offersResponse(fixture())
          : url.includes('/cart/suggestions')
            ? new Response('[]')
            : request(url, options),
      ),
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <CartPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  }
  const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as Response;
  afterEach(() => onlineManager.setOnline(true));

  it('UC-05.5/AC4 ADR-237 sau khi dang nhap gop gio: hien "Da gop N mon" mot lan roi xoa', async () => {
    sessionStorage.setItem(
      'cartMergeNotice',
      JSON.stringify({
        intent: 'browse',
        mergedLines: 2,
        selectedLines: 0,
        reducedLines: [{ variantId: 'v1', requested: 6, quantity: 4 }],
      }),
    );
    renderCart(async () => ok(fixture()));
    expect(await screen.findByTestId('cart-merge-notice')).toHaveTextContent(
      'Đã gộp 2 món từ giỏ trước khi đăng nhập. 1 món giảm số lượng vì cửa hàng chỉ còn đủ chừng đó.',
    );
    expect(sessionStorage.getItem('cartMergeNotice')).toBeNull();
  });

  it('UC-05.5/AC4 ADR-237 mở giỏ trước khi gộp xong: kết quả gộp lưu sau vẫn hiện ngay, không cần tải lại', async () => {
    renderCart(async () => ok(fixture()));
    await screen.findAllByText('Áo thử');
    expect(screen.queryByTestId('cart-merge-notice')).not.toBeInTheDocument();
    act(() =>
      saveCartMergeNotice({ intent: 'browse', mergedLines: 3, selectedLines: 0, reducedLines: [] }),
    );
    expect(await screen.findByTestId('cart-merge-notice')).toHaveTextContent(
      'Đã gộp 3 món từ giỏ trước khi đăng nhập.',
    );
    await waitFor(() => expect(sessionStorage.getItem('cartMergeNotice')).toBeNull());
  });

  it('mở giỏ lúc đang mất mạng (truy vấn bị treo, chưa có dữ liệu): báo đang tải, không nói giỏ trống; có mạng lại thì hiện giỏ', async () => {
    onlineManager.setOnline(false);
    renderCart(async () => ok(fixture()));
    expect(screen.getByText('Đang tải giỏ hàng…')).toBeInTheDocument();
    expect(screen.queryByText('Giỏ của bạn đang trống')).not.toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
    act(() => onlineManager.setOnline(true));
    expect(await screen.findByRole('checkbox', { name: 'Chọn Áo thử' })).toBeInTheDocument();
  });

  it('mở bảng đổi phân loại lúc mất mạng (truy vấn bị treo): báo đang tải, không nói "Không tải được"; có mạng lại thì hiện lựa chọn', async () => {
    const variant = {
      id: 'v1',
      sku: 'M',
      colorCode: 'den',
      sizeCode: 'M',
      price: '449000',
      listPrice: null,
      availableQuantity: 10,
    };
    const product = {
      slug: 'ao-thu',
      colors: [{ code: 'den', name: 'Đen', hex: '#000' }],
      variants: [variant],
    };
    renderCart(async (url) => ok(String(url).includes('/products/ao-thu') ? product : fixture()));
    const toggle = await screen.findByRole('button', { name: /Phân loại M \/ Đen/ });
    act(() => onlineManager.setOnline(false));
    fireEvent.click(toggle);
    expect(screen.getByText('Đang tải phân loại…')).toBeInTheDocument();
    expect(screen.queryByText(/Không tải được phân loại/)).not.toBeInTheDocument();
    act(() => onlineManager.setOnline(true));
    expect(await screen.findByRole('button', { name: 'Đổi món này' })).toBeInTheDocument();
  });

  it('không tải được giỏ: báo lỗi kèm nút thử lại, bấm thì hiện giỏ', async () => {
    let failed = false;
    renderCart(async () => {
      if (!failed) {
        failed = true;
        throw new TypeError('Failed to fetch');
      }
      return ok(fixture());
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Không tải được giỏ hàng.');
    fireEvent.click(screen.getByRole('button', { name: /Thử lại/ }));
    expect(await screen.findByRole('checkbox', { name: 'Chọn Áo thử' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('đổi số lượng lúc mất kết nối: nói rõ chưa biết kết quả, không in "Failed to fetch"', async () => {
    renderCart(async (_url, options) => {
      if (options.method !== 'GET') throw new TypeError('Failed to fetch');
      return ok(fixture());
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Tăng số lượng Áo thử' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Không kết nối được tới máy chủ. Chưa rõ thao tác đã được ghi nhận hay chưa, hãy kiểm tra lại trước khi thử lại.',
    );
    expect(screen.queryByText(/Failed to fetch/)).not.toBeInTheDocument();
  });

  it('máy chủ từ chối đổi số lượng (409): giữ nguyên câu của máy chủ', async () => {
    renderCart(async (_url, options) => {
      if (options.method === 'GET') return ok(fixture());
      return {
        ok: false,
        status: 409,
        json: async () => ({
          statusCode: 409,
          code: 'CONFLICT',
          message: 'Chỉ còn 2 sản phẩm.',
          path: '/api/cart/items/v1',
          timestamp: '2026-11-21T00:00:00Z',
        }),
      } as Response;
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Tăng số lượng Áo thử' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Chỉ còn 2 sản phẩm.');
  });

  it('BUG-072: sản phẩm đã ngừng bán (productAvailable: false) hiển thị chữ thường, không gắn link 404', async () => {
    const base = fixture();
    const cart = {
      ...base,
      items: [
        {
          ...base.items[0]!,
          isActive: false,
          productAvailable: false,
          availability: 'INACTIVE' as const,
          isSelected: false,
          canCheckout: false,
        },
      ],
      selectedItemCount: 0,
      total: '0.00',
    };
    renderCart(async () => ok(cart));
    expect(await screen.findByText('Áo thử')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Áo thử' })).not.toBeInTheDocument();
  });

  it('BUG-079: lỗi cũ của mutation tăng số lượng được xóa ngay khi thực hiện thao tác anh em thành công', async () => {
    const base = fixture();
    renderCart(async (url, options) => {
      if (options.method === 'GET') return ok(base);
      if (
        url.includes('/cart/items/v1') &&
        options.method === 'PATCH' &&
        String(options.body ?? '').includes('"quantity"')
      ) {
        return {
          ok: false,
          status: 409,
          json: async () => ({
            statusCode: 409,
            code: 'CONFLICT',
            message: 'Chỉ còn 2 sản phẩm.',
            path: '/api/cart/items/v1',
            timestamp: '2026-12-03T00:00:00Z',
          }),
        } as Response;
      }
      return ok({
        ...base,
        items: [{ ...base.items[0]!, isSelected: false }],
        selectedItemCount: 0,
        total: '0.00',
      });
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Tăng số lượng Áo thử' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Chỉ còn 2 sản phẩm.');

    // Bấm bỏ chọn sản phẩm (selectMut) thành công -> xóa sạch thông báo lỗi cũ của updateMut
    fireEvent.click(screen.getByRole('checkbox', { name: 'Chọn Áo thử' }));
    await waitFor(() => expect(screen.queryByText('Chỉ còn 2 sản phẩm.')).not.toBeInTheDocument());
  });

  it('PH-02 (#246) xóa toàn bộ giỏ mở hộp xác nhận: bấm Giữ lại không gửi DELETE, xác nhận mới xóa', async () => {
    const view = setup(fixture());
    fireEvent.click(await screen.findByRole('button', { name: 'Xóa toàn bộ giỏ' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Xóa toàn bộ giỏ hàng?')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Giữ lại' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(
      view.request.mock.calls.some(
        ([url, init]) => url.endsWith('/cart') && init.method === 'DELETE',
      ),
    ).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Xóa toàn bộ giỏ' }));
    const confirmDialog = await screen.findByRole('dialog');
    fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Xóa toàn bộ' }));
    expect(await screen.findByText('Giỏ của bạn đang trống')).toBeInTheDocument();
    expect(
      view.request.mock.calls.some(
        ([url, init]) => url.endsWith('/cart') && init.method === 'DELETE',
      ),
    ).toBe(true);
  });

  it('PH-02 (#246) hiển thị thông báo Mua lại khi chuyển từ trang đơn hàng và ẩn khi thao tác tiếp', async () => {
    setup(fixture(), () => ({}), {
      pathname: '/gio-hang',
      state: { reorderNotice: 'Đã thêm 1/2 sản phẩm từ đơn FRTEST vào giỏ.' },
    });
    expect(
      await screen.findByText('Đã thêm 1/2 sản phẩm từ đơn FRTEST vào giỏ.'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Chọn Áo thử' }));
    await waitFor(() =>
      expect(
        screen.queryByText('Đã thêm 1/2 sản phẩm từ đơn FRTEST vào giỏ.'),
      ).not.toBeInTheDocument(),
    );
  });
});
