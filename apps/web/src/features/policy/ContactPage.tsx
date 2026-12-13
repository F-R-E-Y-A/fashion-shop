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
      <dl className={styles.contactRows}>
        <div className={styles.contactRow}>
          <dt className={styles.contactLabel}>Hotline chăm sóc khách hàng</dt>
          <dd>
            <a
              className={styles.contactValue}
              href={`tel:${SHOP_POLICY_INFO.hotline.replace(/\s/g, '')}`}
            >
              {SHOP_POLICY_INFO.hotline}
            </a>
            <span className={styles.contactNote}>{SHOP_POLICY_INFO.workingHours}</span>
          </dd>
        </div>
        <div className={styles.contactRow}>
          <dt className={styles.contactLabel}>Email hỗ trợ</dt>
          <dd>
            <a className={styles.contactValue} href={`mailto:${SHOP_POLICY_INFO.supportEmail}`}>
              {SHOP_POLICY_INFO.supportEmail}
            </a>
            <span className={styles.contactNote}>Phản hồi trong vòng 24 giờ làm việc.</span>
          </dd>
        </div>
        <div className={styles.contactRow}>
          <dt className={styles.contactLabel}>Địa chỉ cửa hàng</dt>
          <dd>
            <span className={styles.contactValue}>{SHOP_POLICY_INFO.address}</span>
          </dd>
        </div>
      </dl>

      <section>
        <h2 className={styles.sectionTitle}>Tự tra cứu nhanh</h2>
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
