import styles from './Checkout.module.css';
import type { GatewayOption } from './types.js';

/**
 * The noi dia mau VNPAY cong bo cho moi truong sandbox. Chi hien khi MAY CHU bao cong dang o che do
 * thu (testMode): ban chay that khong bao gio thay khoi nay.
 */
export function TestCardNote({ gateway }: { gateway: GatewayOption | undefined }) {
  if (gateway?.code !== 'VNPAY' || !gateway.testMode) return null;
  return (
    <div className={styles.orderNote} role="note" aria-label="Thẻ thử VNPAY">
      <p className={styles.orderNoteTitle}>Bản thử: không trừ tiền thật</p>
      <p className={styles.orderNoteBody}>
        Trên trang VNPAY chọn “Thẻ nội địa và tài khoản ngân hàng”, ngân hàng <strong>NCB</strong>,
        rồi nhập thẻ mẫu:
      </p>
      <dl className={styles.testCard}>
        <div>
          <dt>Số thẻ</dt>
          <dd>9704198526191432198</dd>
        </div>
        <div>
          <dt>Chủ thẻ</dt>
          <dd>NGUYEN VAN A</dd>
        </div>
        <div>
          <dt>Ngày phát hành</dt>
          <dd>07/15</dd>
        </div>
        <div>
          <dt>Mã OTP</dt>
          <dd>123456</dd>
        </div>
      </dl>
    </div>
  );
}
