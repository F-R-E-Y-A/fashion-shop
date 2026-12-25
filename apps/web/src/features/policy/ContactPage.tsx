import { Link } from 'react-router-dom';

import { useShopPolicyInfo } from './policy-shop-info.js';
import { PolicyLayout } from './PolicyLayout.js';
import styles from './PolicyPages.module.css';

export function ContactPage() {
  const shopInfo = useShopPolicyInfo();
  return (
    <PolicyLayout
      eyebrow="HỖ TRỢ KHÁCH HÀNG"
      title="Liên hệ với chúng tôi"
      lead={`Đội ngũ ${shopInfo.shopName} sẵn sàng hỗ trợ về đơn hàng, tư vấn kích cỡ, giao hàng và hoàn tiền.`}
    >
      <dl className={styles.contactRows}>
        <div className={styles.contactRow}>
          <dt className={styles.contactLabel}>Hotline chăm sóc khách hàng</dt>
          <dd>
            <a className={styles.contactValue} href={`tel:${shopInfo.hotline.replace(/\s/g, '')}`}>
              {shopInfo.hotline}
            </a>
            <span className={styles.contactNote}>{shopInfo.workingHours}</span>
          </dd>
        </div>
        <div className={styles.contactRow}>
          <dt className={styles.contactLabel}>Email hỗ trợ</dt>
          <dd>
            <a className={styles.contactValue} href={`mailto:${shopInfo.supportEmail}`}>
              {shopInfo.supportEmail}
            </a>
            <span className={styles.contactNote}>Phản hồi trong vòng 24 giờ làm việc.</span>
          </dd>
        </div>
        <div className={styles.contactRow}>
          <dt className={styles.contactLabel}>Địa chỉ cửa hàng</dt>
          <dd>
            <span className={styles.contactValue}>{shopInfo.address}</span>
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
