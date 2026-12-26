import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { OtpPurpose, type Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { OtpService } from '../auth/index.js';
import type { CartOwner } from '../cart/index.js';
import { NotificationsService } from '../notifications/index.js';
import { OrdersService } from '../orders/index.js';
import { CheckoutAddressService } from '../users/index.js';
import { CheckoutService } from './checkout.service.js';
import {
  GUEST_LOOKUP_TOKEN_MINUTES,
  hashGuestOrderToken,
  isGuestOrderToken,
} from './guest-access.js';

const NOT_FOUND = 'Không tìm thấy đơn hàng.';
const NIL_UUID = '00000000-0000-4000-8000-000000000000';
/** Cung mot cau cho moi truong hop: khong lo ma don hay email co ton tai. */
export const LOOKUP_ACCEPTED =
  'Nếu mã đơn và email khớp một đơn mua không cần tài khoản, mã xác minh đã được gửi tới email đó.';

/**
 * Mot ma, mot cau cho moi lan xac minh hong: sai, het han, het luot hay cap ma don + email khong co
 * that. Tach rieng thi "het han", "het luot" chi xay ra voi don co that, tuc la lo cap do co that.
 */
const LOOKUP_FAILED = {
  error: 'LOOKUP_CODE_INVALID',
  message:
    'Mã xác minh không đúng, đã hết hạn hoặc đã nhập sai quá 5 lần. Kiểm tra lại hoặc gửi mã mới.',
} as const;

/**
 * Don cua khach vang lai sau khi dat (ADR-236): mo don bang ma truy cap, tra cuu bang ma don + email
 * + OTP, va gan don vao tai khoan khi email da xac minh. Ma truy cap chi luu SHA-256.
 */
@Injectable()
export class GuestOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly checkout: CheckoutService,
    private readonly otp: OtpService,
    private readonly notifications: NotificationsService,
    private readonly orders: OrdersService,
    private readonly users: CheckoutAddressService,
  ) {}

  /**
   * Chu don tu ma truy cap. Sai dang, sai ma, het han, ma cua don khac hay don da gan tai khoan deu
   * tra cung mot 404: ke do ma khong phan biet duoc don co ton tai hay khong.
   */
  async ownerByToken(orderId: string, token: string | undefined): Promise<CartOwner> {
    if (!isGuestOrderToken(token)) throw new NotFoundException(NOT_FOUND);
    const row = await this.prisma.guestOrderToken.findUnique({
      where: { tokenHash: hashGuestOrderToken(token) },
      select: {
        orderId: true,
        expiresAt: true,
        guestOrder: {
          select: { guestToken: true, claimedAt: true, order: { select: { userId: true } } },
        },
      },
    });
    if (
      !row ||
      row.orderId !== orderId ||
      (row.expiresAt && row.expiresAt <= new Date()) ||
      row.guestOrder.claimedAt !== null ||
      row.guestOrder.order.userId
    )
      throw new NotFoundException(NOT_FOUND);
    return { guestToken: row.guestOrder.guestToken };
  }

  async view(orderId: string, token: string | undefined) {
    const owner = await this.ownerByToken(orderId, token);
    return this.checkout.view(await this.checkout.ownedOrder(orderId, owner));
  }

  /** Trang quay ve tu cong: tim don theo ma thanh toan, roi van phai dung ma truy cap cua don do. */
  async byPayment(reference: string, token: string | undefined) {
    const payment = await this.checkout.payments.byReference(reference);
    return this.view(payment?.orderId ?? NIL_UUID, token);
  }

  /**
   * Tra cuu buoc 1: ma don + email khop mot don khach chua gan tai khoan thi gui OTP qua email (hang
   * doi email cung transaction). Khong khop thi im lang; controller luon tra LOOKUP_ACCEPTED.
   */
  async requestLookup(orderCode: string, email: string) {
    await this.prisma.$transaction(async (tx) => {
      const order = await this.findGuestOrder(orderCode, email, tx);
      if (!order) return;
      // Chung chinh sach OTP cua auth: 6 so, 10 phut, 5 lan thu, 60 giay moi gui lai.
      const otp = await this.otp.issueIfCooldownElapsed(tx, {
        email,
        purpose: OtpPurpose.ORDER_LOOKUP,
      });
      if (!otp) return;
      await this.notifications.deliver([], tx, {
        to: email,
        subject: `[F.R.E.Y.A.] Mã xác minh tra cứu đơn ${order.orderCode}`,
        text: `Mã xác minh để xem đơn ${order.orderCode}: ${otp.code}\nMã có hiệu lực 10 phút. Không chia sẻ mã này cho ai, kể cả nhân viên shop.\nNếu bạn không yêu cầu, hãy bỏ qua email này.`,
      });
    });
  }

  /**
   * Tra cuu buoc 2: dung OTP thi cap ma truy cap co han GUEST_LOOKUP_TOKEN_MINUTES. Ket qua OTP chi
   * doc sau khi transaction commit de lan nhap sai van duoc dem (OtpService.verify).
   */
  async verifyLookup(orderCode: string, email: string, code: string) {
    const granted = await this.prisma.$transaction(async (tx) => {
      const order = await this.findGuestOrder(orderCode, email, tx);
      if (!order) return null;
      const { status } = await this.otp.verify(tx, {
        email,
        purpose: OtpPurpose.ORDER_LOOKUP,
        code,
      });
      if (status !== 'VERIFIED') return null;
      const expiresAt = new Date(Date.now() + GUEST_LOOKUP_TOKEN_MINUTES * 60_000);
      const accessToken = await this.checkout.grantGuestAccess(order.id, null, tx, expiresAt);
      return { orderId: order.id, accessToken, expiresAt: expiresAt.toISOString() };
    });
    if (granted) return granted;
    throw new UnprocessableEntityException(LOOKUP_FAILED);
  }

  /**
   * Gan moi don khach co cung email vao tai khoan dang dang nhap (ADR-236 diem 4). Chi khi email cua
   * tai khoan da xac minh: chung minh so huu email nhan xac nhan don. Goi lai khong gan trung.
   */
  async claim(userId: string) {
    const email = await this.users.verifiedEmail(userId);
    if (!email)
      throw new ForbiddenException({
        error: 'EMAIL_NOT_VERIFIED',
        message: 'Xác minh email của tài khoản trước khi lưu đơn vào tài khoản.',
      });
    const orderIds = await this.prisma.$transaction(async (tx) => {
      const ids = await this.orders.attachGuestOrders(userId, email, tx);
      if (ids.length)
        await tx.guestOrder.updateMany({
          where: { orderId: { in: ids } },
          data: { claimedAt: new Date() },
        });
      return ids;
    });
    return { claimed: orderIds.length, orderIds };
  }

  private findGuestOrder(orderCode: string, email: string, tx: Prisma.TransactionClient) {
    return tx.order.findFirst({
      where: {
        orderCode,
        userId: null,
        customerEmail: { equals: email, mode: 'insensitive' },
        guestOrder: { is: { claimedAt: null } },
      },
      select: { id: true, orderCode: true },
    });
  }
}
