/**
 * Tin hieu giua hai feature quanh viec gop gio luc dang nhap (ADR-237), o `core` nhu `CART_ADDED_EVENT`:
 * tai khoan (RequireAuth, AuthProvider) ghi y dinh va ket qua gop, gio doc. Chi luu va doc lai, cau
 * chu cho khach nam o feature gio (`cart-merge-notice.ts`).
 *
 * Y dinh song trong sessionStorage vi dang nhap Google/Zalo roi trang va quay lai cung tab; het han
 * sau 15 phut de khach bo dang nhap o trang thanh toan, di xem hang, roi dang nhap tu dau trang thi
 * khong bi gop theo kieu thanh toan.
 */
export type CartMergeIntent = 'browse' | 'checkout';

export interface CartMergeSummary {
  /** Y dinh may chu da ap dung: `checkout` ma phien khach khong chon mon nao thi may chu gop nhu `browse`. */
  intent: CartMergeIntent;
  mergedLines: number;
  selectedLines: number;
  reducedLines: { variantId: string; requested: number; quantity: number }[];
}

const INTENT_KEY = 'cartMergeIntent';
const NOTICE_KEY = 'cartMergeNotice';
export const CART_MERGE_INTENT_TTL_MS = 15 * 60 * 1000;
/** Phat khi luu ket qua gop: trang gio dang mo hien thong bao ngay, khong cho tai lai. */
export const CART_MERGE_NOTICE_EVENT = 'freya:cart-merge-notice';

function storage(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null; // trinh duyet chan storage: gop nhu browse, khong bao
  }
}

/**
 * Doc, ghi, xoa ma khong nem: day tran (QuotaExceededError) hay storage bi chan khong duoc lam hong
 * luong gop gio, nhat la buoc xoa `guestToken` sau khi gop xong.
 */
function read(key: string): string | null {
  try {
    return storage()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    storage()?.setItem(key, value);
  } catch {
    // bo qua: mat y dinh thi gop nhu browse, mat thong bao thi khong bao
  }
}

function remove(key: string): void {
  try {
    storage()?.removeItem(key);
  } catch {
    // bo qua
  }
}

export function rememberCartMergeIntent(intent: CartMergeIntent, now = Date.now()): void {
  write(INTENT_KEY, JSON.stringify({ intent, at: now }));
}

/** Doc mot lan roi xoa. Khong co, hong hay qua han thi la `browse`. */
export function takeCartMergeIntent(now = Date.now()): CartMergeIntent {
  const raw = read(INTENT_KEY);
  remove(INTENT_KEY);
  if (!raw) return 'browse';
  try {
    const saved = JSON.parse(raw) as { intent?: unknown; at?: unknown };
    const fresh = typeof saved.at === 'number' && now - saved.at <= CART_MERGE_INTENT_TTL_MS;
    return fresh && saved.intent === 'checkout' ? 'checkout' : 'browse';
  } catch {
    return 'browse';
  }
}

/** Chi giu khi that su co mon duoc gop; trang gio doc va hien mot lan. */
export function saveCartMergeNotice(summary: CartMergeSummary): void {
  if (summary.mergedLines <= 0) return;
  write(NOTICE_KEY, JSON.stringify(summary));
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(CART_MERGE_NOTICE_EVENT));
}

export function peekCartMergeNotice(): CartMergeSummary | null {
  const raw = read(NOTICE_KEY);
  if (!raw) return null;
  try {
    const summary = JSON.parse(raw) as CartMergeSummary;
    return typeof summary.mergedLines === 'number' && Array.isArray(summary.reducedLines)
      ? summary
      : null;
  } catch {
    return null;
  }
}

export function clearCartMergeNotice(): void {
  remove(NOTICE_KEY);
}

/** Nghe ket qua gop moi luu; tra ve ham huy dang ky. */
export function onCartMergeNotice(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  window.addEventListener(CART_MERGE_NOTICE_EVENT, listener);
  return () => window.removeEventListener(CART_MERGE_NOTICE_EVENT, listener);
}
