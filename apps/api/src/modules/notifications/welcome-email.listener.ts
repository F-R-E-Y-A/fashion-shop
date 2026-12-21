import { Injectable, type OnModuleInit } from '@nestjs/common';

import { NotificationType } from '../../generated/prisma/enums.js';
import type { MailMessage } from '../../infra/mail/mail.service.js';
import { AuthEventsService, type EmailVerifiedUser } from '../auth/index.js';
import { PromotionsService } from '../promotions/index.js';
import { escapeHtml } from './email-html.js';
import { formatVnd } from './format.js';
import { NotificationsService } from './notifications.service.js';

type WelcomeVoucher = NonNullable<Awaited<ReturnType<PromotionsService['welcomeVoucher']>>>;

/** "50.000đ" hoac "10% (toi da 50.000đ)", "cho don tu 300.000đ". */
export function describeWelcomeVoucher(voucher: Omit<WelcomeVoucher, 'code' | 'endsAt'>) {
  const amount =
    voucher.discountType === 'PERCENTAGE'
      ? `${Number(voucher.discountValue)}%${voucher.maxDiscountAmount ? ` (tối đa ${formatVnd(voucher.maxDiscountAmount)})` : ''}`
      : (formatVnd(voucher.discountValue) ?? '');
  const condition =
    voucher.minOrderAmount && Number(voucher.minOrderAmount) > 0
      ? ` cho đơn từ ${formatVnd(voucher.minOrderAmount)}`
      : '';
  return { amount, condition };
}

/**
 * ADR-238 quyen loi 5: email chao mung kem ma, gui khi email tai khoan vua duoc xac minh (dang ky + OTP,
 * hoac Google/Zalo co email da xac minh). Notifications nghe su kien cua auth vi promotions khong import
 * duoc notifications (notifications da import promotions).
 */
@Injectable()
export class WelcomeEmailListener implements OnModuleInit {
  constructor(
    private readonly events: AuthEventsService,
    private readonly promotions: PromotionsService,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit(): void {
    this.events.onEmailVerified((user) => this.send(user));
  }

  async send(user: EmailVerifiedUser): Promise<void> {
    const voucher = await this.promotions.welcomeVoucher();
    const offer = voucher ? describeWelcomeVoucher(voucher) : null;
    const title = offer
      ? `Chào mừng bạn: mã giảm ${offer.amount} cho đơn đầu tiên`
      : 'Chào mừng bạn đến với F.R.E.Y.A.';
    const message = offer
      ? `Tài khoản đã sẵn sàng. Nhập mã ${voucher!.code} khi thanh toán để giảm ${offer.amount}${offer.condition}. Mã dùng cho đơn đầu tiên đặt bằng tài khoản.`
      : 'Tài khoản đã sẵn sàng. Đơn đặt khi đăng nhập được miễn phí giao từ mức thấp hơn và lưu số đo để gợi ý cỡ.';
    await this.notifications.deliver(
      [
        {
          userId: user.id,
          type: NotificationType.SYSTEM,
          title,
          message,
          link: '/',
          eventKey: `welcome:${user.id}`,
        },
      ],
      undefined,
      this.email(user.email, title, message, voucher?.code ?? null),
    );
  }

  private email(to: string, title: string, message: string, code: string | null): MailMessage {
    const url = `${this.notifications.publicWebBaseUrl()}/`;
    const codeHtml = code
      ? `<p style="font-size: 22px; letter-spacing: 2px; font-weight: 700; background: #fdfaf7; border-left: 4px solid #6b3e26; padding: 12px 16px;">${escapeHtml(code)}</p>`
      : '';
    return {
      to,
      subject: `[F.R.E.Y.A.] ${title}`,
      text: `${message}\n\nMua sắm: ${url}`,
      html: `
        <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px;">
          <h2 style="color: #6b3e26; margin-bottom: 8px;">F.R.E.Y.A. Fashion</h2>
          <h3 style="margin-top: 0;">${escapeHtml(title)}</h3>
          <p>${escapeHtml(message)}</p>
          ${codeHtml}
          <p style="margin: 20px 0;">
            <a href="${escapeHtml(url)}" style="display: inline-block; background: #6b3e26; color: #fff; text-decoration: none; padding: 10px 18px; border-radius: 6px; font-weight: 600;">Mua sắm ngay</a>
          </p>
        </div>
      `,
    };
  }
}
