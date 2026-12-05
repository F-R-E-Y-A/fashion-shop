import { formatPrice } from '@/core';

import { SHOP_POLICY_INFO } from './policy-shop-info.js';
import { PolicyLayout } from './PolicyLayout.js';
import styles from './PolicyPages.module.css';

const FAQ_ITEMS = [
  {
    q: 'Cửa hàng có hỗ trợ trả hàng không? Nếu chọn nhầm cỡ thì xử lý thế nào?',
    a: `Bạn có thể gửi yêu cầu trả hàng và hoàn tiền trong vòng ${SHOP_POLICY_INFO.returnWindowDays} ngày kể từ khi nhận hàng nếu sản phẩm còn nguyên tem mác. Hệ thống hiện chỉ hỗ trợ trả hàng và hoàn tiền (không hoán trực tiếp sang mẫu hay cỡ khác); nếu cần cỡ khác, bạn gửi trả hàng để nhận hoàn tiền và đặt đơn mới.`,
  },
  {
    q: 'Đơn hàng bao nhiêu thì được miễn phí giao hàng?',
    a: `Đơn hàng có tiền hàng sau giảm giá từ ${formatPrice(SHOP_POLICY_INFO.freeShipThreshold)} trở lên được miễn phí vận chuyển. Phí giao hàng cụ thể luôn hiển thị rõ ở bước thanh toán trước khi xác nhận đặt đơn.`,
  },
  {
    q: 'Tôi có thể thanh toán bằng những phương thức nào?',
    a: 'Cửa hàng hỗ trợ thanh toán khi nhận hàng (COD theo hạn mức hiện hành), VNPAY và MoMo.',
  },
  {
    q: 'Làm sao để chọn đúng kích cỡ trước khi đặt mua?',
    a: 'Trên mỗi trang sản phẩm đều có bảng kích cỡ và công cụ gợi ý cỡ theo chiều cao, cân nặng và sở thích mặc ôm/vừa/rộng.',
  },
  {
    q: 'Tôi có thể tải dữ liệu cá nhân hoặc xóa tài khoản của mình không?',
    a: 'Có. Trong mục Tài khoản → Quyền riêng tư & dữ liệu, bạn có thể xuất tệp JSON dữ liệu cá nhân hoặc xóa tài khoản vĩnh viễn. Các đơn hàng cũ sẽ được ẩn danh hóa để đảm bảo nghĩa vụ kế toán và không còn gắn với thông tin cá nhân của bạn.',
  },
] as const;

export function FaqPage() {
  return (
    <PolicyLayout
      eyebrow="HỖ TRỢ KHÁCH HÀNG"
      title="Câu hỏi thường gặp"
      lead="Giải đáp nhanh các thắc mắc phổ biến về mua sắm, giao hàng, thanh toán, trả hàng và quyền riêng tư."
    >
      <div className={styles.faqList}>
        {FAQ_ITEMS.map((item) => (
          <details key={item.q} className={styles.faqItem}>
            <summary>{item.q}</summary>
            <p>{item.a}</p>
          </details>
        ))}
      </div>
    </PolicyLayout>
  );
}
