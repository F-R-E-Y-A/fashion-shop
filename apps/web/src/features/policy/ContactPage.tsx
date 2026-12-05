import { Link } from 'react-router-dom';

import { SHOP_POLICY_INFO } from './policy-shop-info.js';
import { PolicyLayout } from './PolicyLayout.js';
import styles from './PolicyPages.module.css';

export function ContactPage() {
  return (
    <PolicyLayout
      eyebrow="HỖ TRỢ KHÁCH HÀNG"
      title="Liên hệ với chúng tôi"
      lead={`Đội ngũ ${SHOP_POLICY_INFO.shopName} sẵn sàng hỗ trợ về đơn hàng, tư vấn kích cỡ, giao hàng và hoàn tiền.`}
    >
      <div className={styles.contactCards}>
        <div className={styles.contactCard}>
          <h2>Hotline chăm sóc khách hàng</h2>
          <p>{SHOP_POLICY_INFO.hotline}</p>
          <p>{SHOP_POLICY_INFO.workingHours}</p>
        </div>
        <div className={styles.contactCard}>
          <h2>Email hỗ trợ</h2>
          <p>{SHOP_POLICY_INFO.supportEmail}</p>
          <p>Phản hồi trong vòng 24 giờ làm việc.</p>
        </div>
        <div className={styles.contactCard}>
          <h2>Địa chỉ cửa hàng</h2>
          <p>{SHOP_POLICY_INFO.address}</p>
        </div>
      </div>

      <section>
        <h2>Tự tra cứu nhanh</h2>
        <ul>
          <li>
            Theo dõi trạng thái đơn hàng và vận đơn tại{' '}
            <Link className={styles.inlineLink} to="/tai-khoan/don-hang">
              Đơn hàng của bạn
            </Link>
            .
          </li>
          <li>
            Gửi yêu cầu trả hàng và hoàn tiền tại{' '}
            <Link className={styles.inlineLink} to="/tai-khoan/tra-hang">
              Quản lý trả hàng
            </Link>
            .
          </li>
          <li>
            Tải xuống dữ liệu cá nhân hoặc xóa tài khoản tại{' '}
            <Link className={styles.inlineLink} to="/tai-khoan/quyen-rieng-tu">
              Quyền riêng tư &amp; dữ liệu
            </Link>
            .
          </li>
        </ul>
      </section>
    </PolicyLayout>
  );
}
