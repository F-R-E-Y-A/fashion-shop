export interface VariantForCart {
  variantId: string;
  productId: string;
  name: string;
  variantLabel: string;
  price: string;
  imageUrl: string | null;
  isActive: boolean;
}

export interface CartItemResponse {
  variantId: string;
  productId: string;
  productSlug: string;
  name: string;
  variantLabel: string;
  price: string;
  categorySlug?: string;
  parentCategorySlug?: string;
  /** Gia khach thay lan cuoi, chi co khi khac gia hien tai (ADR-225). */
  previousPrice?: string;
  /** Huong doi gia so voi previousPrice: giam thi chi la tin tot, tang thi web canh bao ro. */
  priceChange?: 'UP' | 'DOWN';
  imageUrl: string | null;
  quantity: number;
  isActive: boolean;
  productAvailable: boolean;
  subtotal: string;
  availableQuantity: number | null;
  availability: 'AVAILABLE' | 'OUT_OF_STOCK' | 'INSUFFICIENT_STOCK' | 'INACTIVE' | 'UNKNOWN';
  isSelected: boolean;
  canCheckout: boolean;
}

export interface CartResponse {
  cartId: string;
  items: CartItemResponse[];
  /** Tong tien tinh theo gia hien tai, khong luu cung. */
  total: string;
  itemCount: number;
  selectedItemCount: number;
  discountAmount: string;
}

/**
 * Y dinh luc dang nhap (ADR-237): `browse` dang xem hang, `checkout` dang thanh toan hoac vua bam
 * Mua ngay. Quyet dinh mon trung lay so lon hon hay lay dung lua chon cua phien khach.
 */
export type CartMergeIntent = 'browse' | 'checkout';

export interface CartMergeSummary {
  intent: CartMergeIntent;
  /** So dong cua gio khach da dua sang gio tai khoan. */
  mergedLines: number;
  /** Che do `checkout`: so dong cua phien khach dang chon, giu nguyen lua chon; mon cu bo chon. */
  selectedLines: number;
  /** Dong bi giam so luong vi chi con du ton: `requested` la so muon dat, `quantity` la so da ghi. */
  reducedLines: { variantId: string; requested: number; quantity: number }[];
}

export interface CartMergeResponse extends CartResponse {
  merge: CartMergeSummary;
}
