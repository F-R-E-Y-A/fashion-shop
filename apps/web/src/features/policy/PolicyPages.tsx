import { Link } from 'react-router-dom';

import { formatPrice } from '@/core';

import { openCookiePreferences } from './cookie-consent.js';
import { useShopPolicyInfo } from './policy-shop-info.js';
import { PolicyLayout } from './PolicyLayout.js';
import styles from './PolicyPages.module.css';

export function ReturnPolicyPage() {
  const shopInfo = useShopPolicyInfo();
  return (
    <PolicyLayout
      eyebrow="CHÍNH SÁCH"
      title="Chính sách trả hàng và hoàn tiền"
      lead={`Áp dụng cho đơn hàng đặt tại ${shopInfo.shopName} trong vòng ${shopInfo.returnWindowDays} ngày kể từ thời điểm giao hàng thành công.`}
    >
      <div className={styles.highlight}>
        <strong>Lưu ý quan trọng:</strong> {shopInfo.shopName} hiện chỉ hỗ trợ{' '}
        <strong>trả hàng và hoàn tiền</strong> (không áp dụng hoán sản phẩm trực tiếp sang mẫu hay
        cỡ khác). Nếu bạn muốn chọn cỡ hoặc màu khác, vui lòng gửi yêu cầu trả hàng để nhận hoàn
        tiền và đặt đơn mới.
      </div>

      <section>
        <h2 className={styles.sectionTitle}>1. Thời hạn và điều kiện áp dụng</h2>
        <ul>
          <li>
            Yêu cầu trả hàng được gửi trong vòng <strong>{shopInfo.returnWindowDays} ngày</strong>{' '}
            kể từ khi đơn hàng chuyển trạng thái Đã giao.
          </li>
          <li>
            Sản phẩm còn nguyên tem mác, chưa qua giặt ủi, chưa sử dụng và còn đủ phụ kiện kèm theo.
          </li>
          <li>
            Chấp nhận trả hàng với các lý do: không vừa kích cỡ, lỗi sản xuất, giao sai mẫu/màu/cỡ,
            hoặc khách không còn nhu cầu sử dụng.
          </li>
        </ul>
      </section>

      <section>
        <h2 className={styles.sectionTitle}>2. Quy trình thực hiện</h2>
        <ol>
          <li>
            Đăng nhập và vào mục{' '}
            <Link className={styles.inlineLink} to="/tai-khoan/don-hang">
              Đơn hàng của bạn
            </Link>{' '}
            để tạo yêu cầu trả hàng, đính kèm ảnh sản phẩm nếu có lỗi.
          </li>
          <li>Bộ phận chăm sóc khách hàng xác nhận yêu cầu và hướng dẫn gửi hàng về kho.</li>
          <li>
            Sau khi kho kiểm tra và xác nhận đã nhận hàng, khoản tiền hoàn được xử lý về cổng thanh
            toán ban đầu (VNPAY / MoMo) hoặc tài khoản ngân hàng bạn cung cấp với đơn COD.
          </li>
        </ol>
      </section>

      <section>
        <h2 className={styles.sectionTitle}>3. Hình thức hoàn tiền</h2>
        <ul>
          <li>
            <strong>Đơn thanh toán trực tuyến (VNPAY, MoMo):</strong> hoàn về tài khoản/ví gốc theo
            thời gian xử lý của cổng thanh toán (thường từ 1–5 ngày làm việc).
          </li>
          <li>
            <strong>Đơn thu hộ (COD):</strong> hoàn chuyển khoản ngân hàng; thông tin tài khoản nhận
            tiền chỉ được lưu tạm cho đến khi hoàn tất và được xóa tự động sau khi hoàn xong.
          </li>
        </ul>
      </section>
    </PolicyLayout>
  );
}

export function ShippingPolicyPage() {
  const shopInfo = useShopPolicyInfo();
  const freeShip = Number(shopInfo.freeShipThreshold);
  const memberFreeShip = Number(shopInfo.memberFreeShipThreshold);
  const freeForAll = Number.isFinite(freeShip) && freeShip <= 0;
  const hasLowerMemberThreshold =
    !freeForAll && Number.isFinite(memberFreeShip) && memberFreeShip < freeShip;
  const memberFreeForAll = hasLowerMemberThreshold && memberFreeShip <= 0;
  return (
    <PolicyLayout
      eyebrow="CHÍNH SÁCH"
      title="Chính sách giao hàng"
      lead="Thông tin về phạm vi giao hàng, mức phí vận chuyển và thời gian nhận hàng dự kiến."
    >
      <section>
        <h2 className={styles.sectionTitle}>1. Phí vận chuyển và ưu đãi miễn phí giao hàng</h2>
        <ul>
          {freeForAll ? (
            <li>Miễn phí vận chuyển cho mọi đơn hàng.</li>
          ) : (
            <>
              <li>
                Miễn phí vận chuyển cho đơn hàng có giá trị tiền hàng sau khuyến mãi từ{' '}
                <strong>{formatPrice(shopInfo.freeShipThreshold)}</strong> trở lên
                {hasLowerMemberThreshold && (
                  <>
                    {' '}
                    (
                    {memberFreeForAll ? (
                      'thành viên đăng nhập được miễn phí mọi đơn'
                    ) : (
                      <>
                        thành viên đăng nhập được miễn phí từ{' '}
                        <strong>{formatPrice(shopInfo.memberFreeShipThreshold)}</strong>
                      </>
                    )}
                    )
                  </>
                )}
                .
              </li>
              <li>
                Với đơn dưới mức trên, phí vận chuyển được tính theo địa chỉ giao hàng và hiển thị
                minh bạch ở bước thanh toán trước khi bạn xác nhận đặt đơn.
              </li>
            </>
          )}
        </ul>
      </section>

      <section>
        <h2 className={styles.sectionTitle}>2. Thời gian giao hàng dự kiến</h2>
        <ul>
          <li>Nội thành TP. Hồ Chí Minh: dự kiến 1–2 ngày làm việc.</li>
          <li>Các tỉnh, thành phố khác trên toàn quốc: dự kiến 2–5 ngày làm việc tùy khu vực.</li>
          <li>
            Trạng thái vận đơn được cập nhật trực tiếp trong trang chi tiết đơn hàng để bạn theo
            dõi.
          </li>
        </ul>
      </section>

      <section>
        <h2 className={styles.sectionTitle}>3. Nhận hàng và thanh toán khi nhận (COD)</h2>
        <ul>
          <li>
            Khách hàng được kiểm tra ngoại quan gói hàng và số lượng sản phẩm khi nhận (không thử
            đồ).
          </li>
          <li>
            Hỗ trợ thanh toán COD theo hạn mức hiện hành của cửa hàng; đơn vượt hạn mức COD có thể
            chọn thanh toán qua VNPAY hoặc MoMo.
          </li>
        </ul>
      </section>
    </PolicyLayout>
  );
}

export function PrivacyPolicyPage() {
  return (
    <PolicyLayout
      eyebrow="PHÁP LÝ & DỮ LIỆU"
      title="Chính sách bảo mật và cookie"
      lead="Cách chúng tôi thu thập, sử dụng, lưu trữ dữ liệu cá nhân và các quyền kiểm soát dữ liệu của bạn."
    >
      <section>
        <h2 className={styles.sectionTitle}>1. Dữ liệu chúng tôi thu thập</h2>
        <ul>
          <li>Thông tin tài khoản: email, họ tên, số điện thoại và sổ địa chỉ giao hàng.</li>
          <li>Thông tin giao dịch: lịch sử đơn hàng, yêu cầu trả hàng, đánh giá sản phẩm.</li>
          <li>Hồ sơ số đo gợi ý kích cỡ (chỉ lưu khi bạn chủ động đồng ý và nhập số đo).</li>
        </ul>
      </section>

      <section>
        <h2 className={styles.sectionTitle}>2. Cookie và phân tích truy cập</h2>
        <ul>
          <li>
            <strong>Cookie thiết yếu (luôn bật):</strong> phục vụ đăng nhập an toàn, chống giả mạo
            phiên và lưu giỏ hàng của bạn.
          </li>
          <li>
            <strong>Cookie phân tích (tùy chọn):</strong> chỉ được nạp khi bạn chủ động bấm đồng ý
            tại hộp tùy chọn cookie. Nếu bạn chọn &ldquo;Chỉ dùng cookie thiết yếu&rdquo;, hệ thống
            không tải bất kỳ script phân tích nào.
          </li>
        </ul>
        <button type="button" className={styles.cookieBtn} onClick={openCookiePreferences}>
          Mở tùy chọn cookie
        </button>
      </section>

      <section>
        <h2 className={styles.sectionTitle}>3. Quyền xuất dữ liệu và tự xóa tài khoản</h2>
        <p>
          Bạn có thể tự tải xuống toàn bộ dữ liệu cá nhân ở định dạng JSON hoặc yêu cầu xóa tài
          khoản vĩnh viễn tại mục{' '}
          <Link className={styles.inlineLink} to="/tai-khoan/quyen-rieng-tu">
            Quyền riêng tư &amp; dữ liệu
          </Link>
          .
        </p>
        <p>
          Khi xóa tài khoản, hồ sơ cá nhân, sổ địa chỉ, giỏ hàng và phiên đăng nhập sẽ bị xóa ngay
          lập tức. Các đơn hàng đã hoàn tất trước đó vẫn được giữ lại cho nghĩa vụ kế toán nhưng đã
          được <strong>ẩn danh hóa</strong> (gỡ liên kết tài khoản, xóa email, tên, số điện thoại và
          địa chỉ chi tiết).
        </p>
      </section>
    </PolicyLayout>
  );
}

export function TermsPage() {
  const shopInfo = useShopPolicyInfo();
  const shopNameWithPeriod = shopInfo.shopName.endsWith('.')
    ? shopInfo.shopName
    : `${shopInfo.shopName}.`;
  return (
    <PolicyLayout
      eyebrow="PHÁP LÝ"
      title="Điều khoản sử dụng"
      lead={`Các quy định chung khi truy cập và mua sắm trên website ${shopNameWithPeriod}`}
    >
      <section>
        <h2 className={styles.sectionTitle}>1. Tài khoản người dùng</h2>
        <ul>
          <li>Khách hàng chịu trách nhiệm bảo mật thông tin đăng nhập và mật khẩu tài khoản.</li>
          <li>
            Cửa hàng có quyền tạm khóa tài khoản nếu phát hiện hành vi gian lận thanh toán, lạm dụng
            mã giảm giá hoặc bom hàng nhiều lần.
          </li>
        </ul>
      </section>

      <section>
        <h2 className={styles.sectionTitle}>2. Đặt hàng, giá bán và khuyến mãi</h2>
        <ul>
          <li>
            Giá bán hiển thị đã bao gồm thuế theo quy định hiện hành (nếu áp dụng) và tính theo VND.
          </li>
          <li>
            Mã giảm giá và ưu đãi tự động áp dụng theo điều kiện công bố tại thời điểm thanh toán;
            mỗi đơn chỉ áp dụng mức ưu đãi phù hợp theo quy định của hệ thống.
          </li>
        </ul>
      </section>

      <section>
        <h2 className={styles.sectionTitle}>3. Hậu mãi và giải quyết tranh chấp</h2>
        <p>
          Mọi yêu cầu trả hàng và hoàn tiền được xử lý theo{' '}
          <Link className={styles.inlineLink} to="/chinh-sach/tra-hang">
            Chính sách trả hàng và hoàn tiền
          </Link>
          . Nếu cần hỗ trợ thêm, vui lòng liên hệ qua trang{' '}
          <Link className={styles.inlineLink} to="/lien-he">
            Liên hệ
          </Link>
          .
        </p>
      </section>
    </PolicyLayout>
  );
}
