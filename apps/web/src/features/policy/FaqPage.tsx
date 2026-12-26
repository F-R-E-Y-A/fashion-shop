import { useId, useState } from 'react';

import { formatPrice } from '@/core';

import { type ShopPolicyInfo, useShopPolicyInfo } from './policy-shop-info.js';
import { PolicyLayout } from './PolicyLayout.js';
import styles from './PolicyPages.module.css';

function buildFaqItems(shopInfo: ShopPolicyInfo) {
  const freeShip = Number(shopInfo.freeShipThreshold);
  const memberFreeShip = Number(shopInfo.memberFreeShipThreshold);
  const freeForAll = Number.isFinite(freeShip) && freeShip <= 0;
  const hasLowerMemberThreshold =
    !freeForAll && Number.isFinite(memberFreeShip) && memberFreeShip < freeShip;
  const memberFreeForAll = hasLowerMemberThreshold && memberFreeShip <= 0;
  const shippingAnswer = freeForAll
    ? 'Cửa hàng hiện miễn phí vận chuyển cho mọi đơn hàng.'
    : hasLowerMemberThreshold
      ? `Đơn hàng có tiền hàng sau giảm giá từ ${formatPrice(shopInfo.freeShipThreshold)} trở lên được miễn phí vận chuyển (${
          memberFreeForAll
            ? 'thành viên đăng nhập được miễn phí mọi đơn'
            : `thành viên đăng nhập được miễn phí từ ${formatPrice(shopInfo.memberFreeShipThreshold)}`
        }). Phí giao hàng cụ thể luôn hiển thị rõ ở bước thanh toán trước khi xác nhận đặt đơn.`
      : `Đơn hàng có tiền hàng sau giảm giá từ ${formatPrice(shopInfo.freeShipThreshold)} trở lên được miễn phí vận chuyển. Phí giao hàng cụ thể luôn hiển thị rõ ở bước thanh toán trước khi xác nhận đặt đơn.`;

  return [
    {
      q: 'Cửa hàng có hỗ trợ trả hàng không? Nếu chọn nhầm cỡ thì xử lý thế nào?',
      a: `Bạn có thể gửi yêu cầu trả hàng và hoàn tiền trong vòng ${shopInfo.returnWindowDays} ngày kể từ khi nhận hàng nếu sản phẩm còn nguyên tem mác. Hệ thống hiện chỉ hỗ trợ trả hàng và hoàn tiền (không hoán trực tiếp sang mẫu hay cỡ khác); nếu cần cỡ khác, bạn gửi trả hàng để nhận hoàn tiền và đặt đơn mới.`,
    },
    {
      q: 'Đơn hàng bao nhiêu thì được miễn phí giao hàng?',
      a: shippingAnswer,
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
}

export function FaqPage() {
  const baseId = useId();
  const shopInfo = useShopPolicyInfo();
  const faqItems = buildFaqItems(shopInfo);
  // Nhieu cau cung mo duoc: khach doi chieu hai cau tra loi khong phai mo di mo lai.
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const toggle = (q: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(q)) next.add(q);
      return next;
    });

  return (
    <PolicyLayout
      eyebrow="HỖ TRỢ KHÁCH HÀNG"
      title="Câu hỏi thường gặp"
      lead="Giải đáp nhanh các thắc mắc phổ biến về mua sắm, giao hàng, thanh toán, trả hàng và quyền riêng tư."
    >
      <div className={styles.faqList}>
        {faqItems.map((item, index) => {
          const expanded = open.has(item.q);
          const buttonId = `${baseId}-q${index}`;
          const panelId = `${baseId}-a${index}`;
          return (
            <div key={item.q} className={styles.faqItem}>
              <h2 className={styles.faqHeading}>
                <button
                  type="button"
                  id={buttonId}
                  className={styles.faqButton}
                  aria-expanded={expanded}
                  aria-controls={panelId}
                  onClick={() => toggle(item.q)}
                >
                  <span>{item.q}</span>
                  <span className={styles.faqIcon} aria-hidden="true" />
                </button>
              </h2>
              <div
                id={panelId}
                role="region"
                aria-labelledby={buttonId}
                className={styles.faqPanel}
                hidden={!expanded}
              >
                <p>{item.a}</p>
              </div>
            </div>
          );
        })}
      </div>
    </PolicyLayout>
  );
}
