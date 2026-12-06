import { Decimal } from 'decimal.js';

import { formatVnd } from './format.js';

/** Mot dong gio dang xet, da ghep gia va kha dung luc quet (ADR-195). */
export interface CartAlertLine {
  variantId: string;
  /** Gia khach da them hoac xac nhan lan cuoi; null khi dong chua co moc gia. */
  acknowledgedPrice: string | null;
  price: string;
  isActive: boolean;
  /** Kha dung da tru moi hold; null khi bien the chua co dong ton (chua biet, khong bao). */
  available: number | null;
  /** Chinh khach dang giu bien the nay cho mot don chua xong: hold cua ho da tru vao kha dung. */
  heldByOwner: boolean;
}

/** Moc da bao cua mot dong gio (bang notification_cart_alerts). */
export interface CartAlertMark {
  variantId: string;
  baselinePrice: string | null;
  notifiedPrice: string | null;
  lowStockNotifiedAt: Date | null;
}

/** Moc chi con gia tri khi cung bien the: khach doi bien the ngay tren dong gio thi xet lai tu dau. */
function current(line: CartAlertLine, mark?: CartAlertMark): CartAlertMark | undefined {
  return mark?.variantId === line.variantId ? mark : undefined;
}

/**
 * Gia hien tai thap hon gia khach da them hoac xac nhan. Moi (mon, muc gia) bao mot lan: cung moc
 * xac nhan thi chi bao lai khi gia xuong sau hon muc da bao; khach xac nhan gia moi thi moc doi va
 * lan giam sau duoc bao.
 */
export function priceDropDue(line: CartAlertLine, mark?: CartAlertMark): boolean {
  if (!line.isActive || line.acknowledgedPrice === null) return false;
  const price = new Decimal(line.price);
  const acknowledged = new Decimal(line.acknowledgedPrice);
  if (!price.lessThan(acknowledged)) return false;
  const seen = current(line, mark);
  if (seen && seen.baselinePrice !== null && seen.notifiedPrice !== null) {
    if (acknowledged.equals(seen.baselinePrice)) return price.lessThan(seen.notifiedPrice);
  }
  return true;
}

/**
 * Con tu 1 toi nguong va chua bao tu lan het hang truoc. Bo qua mon chinh khach dang giu (dang
 * thanh toan, COD cho xac nhan): kha dung thap la do hold cua ho, bao "sap het" la bao sai.
 */
export function lowStockDue(
  line: CartAlertLine,
  mark: CartAlertMark | undefined,
  threshold: number,
): boolean {
  if (!line.isActive || line.heldByOwner || line.available === null) return false;
  if (line.available <= 0 || line.available > threshold) return false;
  return !current(line, mark)?.lowStockNotifiedAt;
}

/**
 * Ton len lai tren nguong thi lan sap het sau duoc bao lai. Het han (0) hay chua co dong ton thi giu
 * moc: het roi nhap lai it hon nguong khong bao lai lan nua.
 */
export function lowStockRearm(
  line: CartAlertLine,
  mark: CartAlertMark | undefined,
  threshold: number,
): boolean {
  if (!current(line, mark)?.lowStockNotifiedAt) return false;
  return line.available !== null && line.available > threshold;
}

const VN_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Ngay theo gio Viet Nam (YYYY-MM-DD): tran mot thong bao moi loai moi ngay tinh theo ngay nay. */
export function vnDay(now: Date): string {
  return VN_DAY.format(now);
}

export interface PriceDropItem {
  name: string;
  variantLabel: string;
  acknowledgedPrice: string;
  price: string;
}

export interface LowStockItem {
  name: string;
  variantLabel: string;
  available: number;
}

export interface CartAlertNotice {
  title: string;
  message: string;
}

function itemName({ name, variantLabel }: { name: string; variantLabel: string }): string {
  return variantLabel ? `${name} (${variantLabel})` : name;
}

function vnd(amount: string): string {
  return formatVnd(amount) ?? '0đ';
}

/** Gom moi mon giam gia cua mot khach thanh mot thong bao: neu mon dau, dem cac mon con lai. */
export function priceDropNotice(items: readonly PriceDropItem[]): CartAlertNotice {
  const [first, ...rest] = items;
  if (!first) throw new Error('priceDropNotice can it nhat mot mon');
  const more = rest.length ? ` và ${rest.length} món khác cũng đang giảm giá` : '';
  return {
    title: 'Món trong giỏ đang giảm giá',
    message: `Trong giỏ của bạn, ${itemName(first)} giảm từ ${vnd(first.acknowledgedPrice)} còn ${vnd(first.price)}${more}. Mở giỏ hàng để xác nhận giá mới.`,
  };
}

/** Gom moi mon sap het cua mot khach thanh mot thong bao. */
export function lowStockNotice(items: readonly LowStockItem[]): CartAlertNotice {
  const [first, ...rest] = items;
  if (!first) throw new Error('lowStockNotice can it nhat mot mon');
  const more = rest.length ? ` và ${rest.length} món khác cũng sắp hết hàng` : '';
  return {
    title: 'Món trong giỏ sắp hết hàng',
    message: `Trong giỏ của bạn, ${itemName(first)} chỉ còn ${first.available} sản phẩm${more}. Mở giỏ hàng để đặt trước khi hết hàng.`,
  };
}
