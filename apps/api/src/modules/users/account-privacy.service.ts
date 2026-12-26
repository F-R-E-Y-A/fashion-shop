import { randomBytes } from 'node:crypto';

import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { UserStatus } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { PasswordHasherService, RoleCode } from '../auth/index.js';
import { OrdersService } from '../orders/index.js';
import { AdminAuditAction, AUDIT_ENTITY_USER } from './admin-audit.js';
import type { DeleteAccountResponse, UserDataExportResponse } from './dto/privacy.dto.js';

const ACTIVE_RETURN_STATUSES = ['REQUESTED', 'APPROVED', 'RECEIVED'] as const;

type DeleteOutcome =
  | { status: 'DELETED'; anonymizedOrdersCount: number }
  | { status: 'NOT_ACTIVE' }
  | { status: 'CANNOT_DELETE_ADMIN' }
  | { status: 'ACTIVE_ORDERS_EXIST' }
  | { status: 'REFUND_OUTSTANDING' }
  | { status: 'ACTIVE_RETURNS_EXIST' };

/**
 * Quyen du lieu ca nhan cua khach (HT-06, viec 90, ADR-206):
 * - Xuat du lieu ca nhan dang JSON (khong gom mat khau bam, token hay tai khoan ngan hang ma hoa).
 * - Tu xoa tai khoan kem an danh hoa don hang cu de bao toan so lieu ke toan/bao cao.
 */
@Injectable()
export class AccountPrivacyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
    private readonly passwordHasher: PasswordHasherService,
  ) {}

  async exportMyData(userId: string): Promise<UserDataExportResponse> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        status: true,
        emailVerifiedAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    if (!user || user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException({
        error: 'UNAUTHORIZED',
        message: 'Phiên đăng nhập không còn hợp lệ.',
      });
    }

    const [addresses, orders, reviews, returns, preferences, bodyProfile] = await Promise.all([
      this.prisma.address.findMany({
        where: { userId },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
        select: {
          id: true,
          recipientName: true,
          phone: true,
          detailAddress: true,
          postalCode: true,
          isDefault: true,
          createdAt: true,
          administrativeArea: {
            select: {
              name: true,
              parent: { select: { name: true } },
            },
          },
        },
      }),
      this.orders.exportUserOrders(userId),
      this.prisma.review.findMany({
        where: { userId, deletedAt: null },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          rating: true,
          content: true,
          isAnonymous: true,
          createdAt: true,
          product: { select: { name: true, slug: true } },
        },
      }),
      this.prisma.return.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          status: true,
          reasonCode: true,
          reason: true,
          refundAccountNumber: true,
          refunds: { select: { accountCipher: true, accountLast4: true } },
          createdAt: true,
        },
      }),
      this.prisma.notificationPreference.findMany({
        where: { userId },
        orderBy: { type: 'asc' },
        select: { type: true },
      }),
      this.prisma.userBodyProfile.findUnique({
        where: { userId },
        select: {
          heightCm: true,
          weightKg: true,
          chestCm: true,
          waistCm: true,
          hipCm: true,
          fitPreference: true,
          consentAt: true,
        },
      }),
    ]);

    return {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      profile: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        phone: user.phone,
        status: user.status,
        emailVerifiedAt: user.emailVerifiedAt?.toISOString() ?? null,
        createdAt: user.createdAt.toISOString(),
        updatedAt: user.updatedAt.toISOString(),
      },
      addresses: addresses.map((a) => ({
        id: a.id,
        recipientName: a.recipientName,
        phone: a.phone,
        province: a.administrativeArea.parent?.name ?? '',
        commune: a.administrativeArea.name,
        detailAddress: a.detailAddress,
        postalCode: a.postalCode,
        isDefault: a.isDefault,
        createdAt: a.createdAt.toISOString(),
      })),
      orders,
      reviews: reviews.map((r) => ({
        id: r.id,
        productName: r.product.name,
        productSlug: r.product.slug,
        rating: r.rating,
        content: r.content,
        isAnonymous: r.isAnonymous,
        createdAt: r.createdAt.toISOString(),
      })),
      returns: returns.map((ret) => ({
        id: ret.id,
        status: ret.status,
        reasonCode: ret.reasonCode,
        reason: ret.reason,
        hasRefundBankAccount: Boolean(
          ret.refundAccountNumber || ret.refunds?.some((r) => r.accountCipher || r.accountLast4),
        ),
        createdAt: ret.createdAt.toISOString(),
      })),
      mutedNotificationTypes: preferences.map((p) => p.type),
      bodyProfile: bodyProfile
        ? {
            heightCm: bodyProfile.heightCm,
            weightKg: bodyProfile.weightKg,
            chestCm: bodyProfile.chestCm,
            waistCm: bodyProfile.waistCm,
            hipCm: bodyProfile.hipCm,
            fitPreference: bodyProfile.fitPreference,
            consentAt: bodyProfile.consentAt.toISOString(),
          }
        : null,
    };
  }

  /**
   * Tu xoa tai khoan (HT-06, ADR-206): xac minh mat khau hien tai ngoai giao dich, sau do khoa dong
   * user va an danh hoa toan bo PII + don hang cu trong mot giao dich nguyen tu. Khong xoa dong
   * `orders` de bao toan ke toan/bao cao; khong cho phep ADMIN tu xoa hoac xoa khi con don/tra hang mo.
   */
  async deleteMyAccount(userId: string, password: string): Promise<DeleteAccountResponse> {
    const account = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        status: true,
        passwordHash: true,
        userRoles: { select: { role: { select: { code: true } } } },
      },
    });
    if (!account || account.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException({
        error: 'UNAUTHORIZED',
        message: 'Phiên đăng nhập không còn hợp lệ.',
      });
    }
    if (account.userRoles.some(({ role }) => role.code === RoleCode.ADMIN)) {
      throw new UnprocessableEntityException({
        error: 'CANNOT_DELETE_ADMIN',
        message: 'Không thể tự xóa tài khoản quản trị viên.',
      });
    }

    const validPassword = await this.passwordHasher.verify(password, account.passwordHash);
    if (!validPassword) {
      // 400 (khong phai 401): trung quy uoc AuthService.changePassword de web khong nham la het han JWT.
      throw new BadRequestException({
        error: 'CURRENT_PASSWORD_INVALID',
        message: 'Mật khẩu hiện tại không đúng.',
      });
    }

    // Sinh hash ngau nhien ngoai transaction de khong giu khoa hang trong luc chay bcrypt.
    const scrambledHash = await this.passwordHasher.hash(randomBytes(32).toString('hex'));
    const now = new Date();

    const outcome = await this.prisma.$transaction<DeleteOutcome>(async (tx) => {
      await tx.$executeRaw`
        SELECT 1 FROM "users" WHERE "id" = ${userId}::uuid FOR NO KEY UPDATE
      `;

      const locked = await tx.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          status: true,
          userRoles: { select: { role: { select: { code: true } } } },
        },
      });
      if (!locked || locked.status !== UserStatus.ACTIVE) {
        return { status: 'NOT_ACTIVE' };
      }
      if (locked.userRoles.some(({ role }) => role.code === RoleCode.ADMIN)) {
        return { status: 'CANNOT_DELETE_ADMIN' };
      }

      const activeOrders = await this.orders.countActiveOrdersForUser(userId, tx);
      if (activeOrders > 0) {
        return { status: 'ACTIVE_ORDERS_EXIST' };
      }

      // Shop con no tien hoan: giu lien ket chu don de admin hoan tiep duoc (review #217).
      if ((await this.orders.countOrdersOwingRefundForUser(userId, tx)) > 0) {
        return { status: 'REFUND_OUTSTANDING' };
      }

      const activeReturns = await tx.return.count({
        where: { userId, status: { in: [...ACTIVE_RETURN_STATUSES] } },
      });
      if (activeReturns > 0) {
        return { status: 'ACTIVE_RETURNS_EXIST' };
      }

      // Xoa so tai khoan hoan tien ma hoa tren bang refunds (ADR-168) truoc khi go userId khoi don/tra hang.
      await tx.refund.updateMany({
        where: {
          OR: [{ returnRequest: { userId } }, { payment: { order: { userId } } }],
        },
        data: {
          accountCipher: null,
          accountIv: null,
          accountTag: null,
          accountLast4: null,
          accountHolder: null,
          bankBin: null,
          eraseAfter: null,
        },
      });

      const anonymizedOrdersCount = await this.orders.anonymizeUserOrders(userId, tx);

      await tx.return.updateMany({
        where: { userId },
        data: {
          userId: null,
          refundBankName: null,
          refundAccountNumber: null,
          refundAccountHolder: null,
        },
      });
      await tx.review.updateMany({
        where: { userId },
        data: { isAnonymous: true },
      });
      await tx.searchQueryLog.updateMany({
        where: { userId },
        data: { userId: null },
      });

      // Xoa toan bo du lieu ca nhan khong phuc vu ke toan.
      await tx.address.deleteMany({ where: { userId } });
      await tx.cart.deleteMany({ where: { userId } });
      await tx.wishlist.deleteMany({ where: { userId } });
      await tx.recentlyViewed.deleteMany({ where: { userId } });
      await tx.userBodyProfile.deleteMany({ where: { userId } });
      await tx.notification.deleteMany({ where: { userId } });
      await tx.notificationPreference.deleteMany({ where: { userId } });
      await tx.otpCode.deleteMany({ where: { OR: [{ userId }, { email: locked.email }] } });
      await tx.passwordResetGrant.deleteMany({ where: { userId } });
      await tx.userOAuthAccount.deleteMany({ where: { userId } });
      await tx.userRecoveryCode.deleteMany({ where: { userId } });
      await tx.userRole.deleteMany({ where: { userId } });

      await tx.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now },
      });

      await tx.user.update({
        where: { id: userId },
        data: {
          status: UserStatus.DISABLED,
          email: `deleted-${userId}@anonymized.local`,
          passwordHash: scrambledHash,
          fullName: null,
          phone: null,
          avatarUrl: null,
          totpEnabled: false,
          totpSecretEncrypted: null,
          totpEnabledAt: null,
          authVersion: { increment: 1 },
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: null,
          action: AdminAuditAction.SELF_DELETE_ACCOUNT,
          entityType: AUDIT_ENTITY_USER,
          entityId: userId,
          metadata: { anonymizedOrdersCount },
        },
      });

      return { status: 'DELETED', anonymizedOrdersCount };
    });

    switch (outcome.status) {
      case 'DELETED':
        return { deleted: true, anonymizedOrdersCount: outcome.anonymizedOrdersCount };
      case 'NOT_ACTIVE':
        throw new UnauthorizedException({
          error: 'UNAUTHORIZED',
          message: 'Phiên đăng nhập không còn hợp lệ.',
        });
      case 'CANNOT_DELETE_ADMIN':
        throw new UnprocessableEntityException({
          error: 'CANNOT_DELETE_ADMIN',
          message: 'Không thể tự xóa tài khoản quản trị viên.',
        });
      case 'ACTIVE_ORDERS_EXIST':
        throw new ConflictException({
          error: 'ACTIVE_ORDERS_EXIST',
          message:
            'Bạn đang có đơn hàng chưa hoàn tất nên chưa thể xóa tài khoản. Vui lòng chờ đơn hoàn tất hoặc hủy đơn trước.',
        });
      case 'REFUND_OUTSTANDING':
        throw new ConflictException({
          error: 'REFUND_OUTSTANDING',
          message:
            'Shop chưa hoàn xong tiền cho đơn đã hủy của bạn nên chưa thể xóa tài khoản. Vui lòng chờ nhận tiền hoàn trước.',
        });
      case 'ACTIVE_RETURNS_EXIST':
        throw new ConflictException({
          error: 'ACTIVE_RETURNS_EXIST',
          message:
            'Bạn đang có yêu cầu trả hàng chưa hoàn tất nên chưa thể xóa tài khoản. Vui lòng chờ xử lý xong trước.',
        });
    }
  }
}
