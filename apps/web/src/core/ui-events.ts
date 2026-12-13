/**
 * Su kien giao dien cap ung dung: noi phat va noi nghe nam o hai feature khac nhau nen ten su kien
 * dat o core, khong ben nao phai import ben kia. Hien co hai su kien: mo hop tim kiem, da them vao gio.
 */
export const OPEN_SEARCH_EVENT = 'freya:open-search';

/** Yeu cau mo hop tim kiem; SearchTrigger tren header nghe va mo. Khong co ai nghe thi khong lam gi. */
export function requestOpenSearch(): void {
  window.dispatchEvent(new Event(OPEN_SEARCH_EVENT));
}

export const CART_ADDED_EVENT = 'freya:cart-added';

/** Mon vua them vao gio, lay tu gio may chu tra ve sau khi them (ten, phan loai, anh that). */
export interface CartAddedDetail {
  name: string;
  variantLabel: string;
  imageUrl: string | null;
  /** So luong vua them lan nay, khong phai tong so luong cua dong trong gio. */
  quantity: number;
}

/** Bao da them vao gio; thong bao noi o khung cua hang nghe va hien. Khong co ai nghe thi khong lam gi. */
export function announceCartAdded(detail: CartAddedDetail): void {
  window.dispatchEvent(new CustomEvent<CartAddedDetail>(CART_ADDED_EVENT, { detail }));
}
