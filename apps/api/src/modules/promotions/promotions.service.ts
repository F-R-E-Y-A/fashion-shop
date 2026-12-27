import { randomBytes } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Decimal } from 'decimal.js';

import { skipOf, toPage } from '../../common/pagination/page.response.js';
import { Prisma } from '../../generated/prisma/client.js';
import {
  DiscountType,
  OrderStatus,
  PromotionStatus,
  VoucherStatus,
} from '../../generated/prisma/enums.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import {
  type CartNextOffer,
  type CartVoucherOffer,
  type VoucherEligibility,
} from './dto/cart-offers.dto.js';
import { CreateVoucherDto } from './dto/create-voucher.dto.js';
import {
  EvaluatedPromotionItem,
  EvaluatePromotionsDto,
  EvaluatePromotionsResponse,
} from './dto/evaluate-promotions.dto.js';
import { ListPromotionsQuery } from './dto/list-promotions.query.js';
import { ListVouchersQuery } from './dto/list-vouchers.query.js';
import {
  CreatePromotionDto,
  PromotionListResponse,
  PromotionResponse,
  UpdatePromotionDto,
} from './dto/promotion.dto.js';
import { UpdateVoucherDto } from './dto/update-voucher.dto.js';
import {
  VoucherApplyResult,
  VoucherListResponse,
  VoucherResponse,
} from './dto/voucher.response.js';
import {
  type CustomerMetrics,
  CustomerSegment,
  CustomerSegmentRule,
  type PromotionContext,
  PromotionEvaluatorService,
} from './engine/index.js';
import { lockPromotion } from './promotion-concurrency.js';
import { validatePromotionConditions } from './promotion-conditions.validator.js';
import { lockVoucher, toIsoString, type VoucherLockedRow } from './voucher-concurrency.js';

type QuotedVoucher = Prisma.VoucherGetPayload<{
  include: { _count: { select: { usages: true; refunds: true } } };
}>;
type CartCategories = Pick<
  NonNullable<EvaluatePromotionsDto['items']>[number],
  'categorySlug' | 'parentCategorySlug'
>[];
const voucherUsageInclude = { _count: { select: { usages: true, refunds: true } } } as const;

function voucherDenied(
  reasonCode: string,
  message: string,
  missingAmount: string | null = null,
): VoucherEligibility {
  return {
    eligible: false,
    discountAmount: '0',
    reasonCode,
    message,
    missingAmount,
    application: null,
  };
}

export function isComplexConditions(conditions: unknown): boolean {
  if (conditions === null || conditions === undefined) return false;
  if (typeof conditions === 'object' && !Array.isArray(conditions)) {
    return Object.keys(conditions as Record<string, unknown>).length > 0;
  }
  return true;
}

@Injectable()
export class PromotionsService {
  private readonly logger = new Logger(PromotionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly evaluator: PromotionEvaluatorService = new PromotionEvaluatorService(),
  ) {}

  async issueRefundVoucher(amount: string, tx: Prisma.TransactionClient) {
    const code = 'HT-' + randomBytes(12).toString('hex').toUpperCase();
    await tx.voucher.create({
      data: {
        code,
        status: 'ACTIVE',
        discountType: 'FIXED_AMOUNT',
        discountValue: amount,
        usageLimit: 1,
        perUserLimit: 1,
      },
    });
    return code;
  }

  private async checkRefundOwner(
    code: string,
    userId: string | undefined,
    db: Prisma.TransactionClient,
  ) {
    const owned =
      userId &&
      (await db.refund.findFirst({
        where: { voucherCode: code, payment: { order: { userId } } },
        select: { id: true },
      }));
    if (!owned) throw new NotFoundException('Mã hoàn tiền không thuộc tài khoản này.');
  }

  /**
   * Tinh toan so tien giam va kiem tra tinh hop le cua voucher (UC-07.2).
   */
  async validateVoucher(
    code: string,
    subtotalInput: string | number,
    userId?: string,
    items?: CartCategories,
    options: { recipientPhone?: string } = {},
  ): Promise<VoucherApplyResult> {
    const subtotal = new Decimal(subtotalInput);
    if (subtotal.lte(0)) {
      throw new BadRequestException('Giá trị đơn hàng phải lớn hơn 0 để áp dụng mã giảm giá');
    }
    const voucher = await this.prisma.voucher.findUnique({
      where: { code: code.trim().toUpperCase() },
      include: voucherUsageInclude,
    });
    const assessment = await this.assessVoucher(
      voucher,
      subtotal,
      items,
      new Date(),
      userId,
      undefined,
      undefined,
      options.recipientPhone,
    );
    if (assessment.application) return assessment.application;
    if (assessment.reasonCode === 'UNAVAILABLE') throw new NotFoundException(assessment.message);
    throw new BadRequestException(assessment.message);
  }

  private async assessVoucher(
    voucher: QuotedVoucher | null,
    subtotal: Decimal,
    items: CartCategories | undefined,
    now: Date,
    userId?: string,
    userUsageCount?: number,
    getMetrics: (id: string) => Promise<CustomerMetrics> = (id) => this.getCustomerMetrics(id),
    recipientPhone?: string,
  ): Promise<VoucherEligibility> {
    if (!voucher || voucher.status !== VoucherStatus.ACTIVE) {
      return voucherDenied('UNAVAILABLE', 'Mã giảm giá không tồn tại hoặc đã ngừng kích hoạt');
    }
    // Voucher hoan tien (ADR-168) chi chu don thay va dung duoc, va phai dung het menh gia.
    if (voucher._count.refunds) {
      const owned =
        userId &&
        (await this.prisma.refund.findFirst({
          where: { voucherCode: voucher.code, payment: { order: { userId } } },
          select: { id: true },
        }));
      if (!owned) return voucherDenied('UNAVAILABLE', 'Mã hoàn tiền không thuộc tài khoản này.');
      if (subtotal.lt(voucher.discountValue)) {
        return voucherDenied(
          'MIN_ORDER',
          'Giá trị đơn phải đủ để dùng hết voucher hoàn tiền.',
          new Decimal(voucher.discountValue).minus(subtotal).toString(),
        );
      }
    }
    if (voucher.startsAt && now < voucher.startsAt) {
      return voucherDenied('NOT_STARTED', 'Mã giảm giá chưa đến ngày bắt đầu có hiệu lực');
    }

    if (voucher.endsAt && now > voucher.endsAt) {
      return voucherDenied('EXPIRED', 'Mã giảm giá đã hết thời hạn sử dụng');
    }

    if (subtotal.lte(0)) {
      return voucherDenied('EMPTY_SELECTION', 'Chọn sản phẩm để áp dụng mã giảm giá');
    }

    if (
      voucher.categorySlug &&
      !items?.some(({ categorySlug, parentCategorySlug }) =>
        [categorySlug, parentCategorySlug].includes(voucher.categorySlug ?? undefined),
      )
    ) {
      return voucherDenied('CATEGORY_MISMATCH', 'Mã giảm giá không áp dụng cho danh mục đã chọn');
    }

    if (voucher.minOrderAmount && subtotal.lt(voucher.minOrderAmount)) {
      const missing = new Decimal(voucher.minOrderAmount).minus(subtotal).toString();
      return voucherDenied(
        'MIN_ORDER',
        `Đơn hàng chưa đạt giá trị tối thiểu ${voucher.minOrderAmount.toFixed(0)}đ để áp dụng mã này`,
        missing,
      );
    }

    if (voucher.usageLimit !== null && voucher._count.usages >= voucher.usageLimit) {
      return voucherDenied('USAGE_LIMIT', 'Mã giảm giá đã hết số lượt sử dụng toàn hệ thống');
    }

    if (userId && voucher.perUserLimit !== null) {
      const usageCount =
        userUsageCount ??
        (await this.prisma.voucherUsage.count({
          where: {
            voucherId: voucher.id,
            userId,
          },
        }));

      if (usageCount >= voucher.perUserLimit) {
        return voucherDenied(
          'CUSTOMER_LIMIT',
          'Bạn đã dùng hết số lượt áp dụng cho phép của mã giảm giá này',
        );
      }
    }

    // ADR-238 quyen loi 5: ma chao mung chi cho don dau dat bang tai khoan, moi SDT nhan hang mot lan.
    if (voucher.isWelcome) {
      const denied = await this.welcomeDenial(voucher.id, userId, recipientPhone);
      if (denied) return denied;
    }

    if (voucher.code === 'CHAOBANMOI') {
      if (!userId) {
        return voucherDenied(
          'LOGIN_REQUIRED',
          'Vui lòng đăng nhập để kiểm tra điều kiện khách hàng mới cho mã CHAOBANMOI',
        );
      }
      const metrics = await getMetrics(userId);
      const segmentRule = new CustomerSegmentRule({ segment: CustomerSegment.NEW_CUSTOMER });
      const result = segmentRule.isSatisfiedBy({
        userId,
        subtotal,
        now,
        customerMetrics: metrics,
      });
      if (!result.passed) {
        return voucherDenied(
          'CUSTOMER_SEGMENT',
          result.reason ?? 'Mã CHAOBANMOI chỉ áp dụng cho đơn hàng đầu tiên của khách hàng mới',
        );
      }
    } else if (voucher.code === 'FREYAVIP') {
      if (!userId) {
        return voucherDenied(
          'LOGIN_REQUIRED',
          'Vui lòng đăng nhập tài khoản VIP để áp dụng mã FREYAVIP',
        );
      }
      const metrics = await getMetrics(userId);
      const segmentRule = new CustomerSegmentRule({ segment: CustomerSegment.VIP_CUSTOMER });
      const result = segmentRule.isSatisfiedBy({
        userId,
        subtotal,
        now,
        customerMetrics: metrics,
      });
      if (!result.passed) {
        return voucherDenied(
          'CUSTOMER_SEGMENT',
          result.reason ??
            'Mã FREYAVIP chỉ áp dụng cho khách hàng hạng VIP (chi tiêu từ 2.000.000đ hoặc từ 3 đơn hàng)',
        );
      }
    }

    const calculatedDiscount =
      voucher.discountType === DiscountType.PERCENTAGE
        ? voucher.maxDiscountAmount
          ? Decimal.min(
              subtotal.mul(voucher.discountValue).div(100).round(),
              voucher.maxDiscountAmount,
            )
          : subtotal.mul(voucher.discountValue).div(100).round()
        : Decimal.min(voucher.discountValue, subtotal);

    const discountAmount = Decimal.min(calculatedDiscount, subtotal);
    const finalAmount = subtotal.sub(discountAmount);

    const application: VoucherApplyResult = {
      valid: true,
      voucherId: voucher.id,
      code: voucher.code,
      discountType: voucher.discountType,
      discountValue: voucher.discountValue.toString(),
      discountAmount: discountAmount.toString(),
      finalAmount: finalAmount.toString(),
      minOrderAmount: voucher.minOrderAmount ? voucher.minOrderAmount.toFixed(0) : null,
      maxDiscountAmount: voucher.maxDiscountAmount ? voucher.maxDiscountAmount.toFixed(0) : null,
      message:
        voucher.discountType === DiscountType.PERCENTAGE
          ? `Áp dụng giảm ${voucher.discountValue.toFixed(0)}% thành công (-${discountAmount.toFixed(0)}đ)`
          : `Áp dụng giảm ${discountAmount.toFixed(0)}đ thành công`,
    };
    return {
      eligible: true,
      discountAmount: application.discountAmount,
      reasonCode: null,
      message: application.message ?? 'Áp dụng mã giảm giá thành công',
      missingAmount: null,
      application,
    };
  }

  async quoteCartOffers(cart: EvaluatePromotionsDto, userId?: string, code?: string) {
    const now = new Date();
    const subtotal = new Decimal(cart.subtotal);
    const normalizedCode = code?.trim().toUpperCase();
    const candidates = await this.prisma.voucher.findMany({
      where: {
        OR: [
          {
            status: VoucherStatus.ACTIVE,
            // Voucher hoan tien cua nguoi khac khong duoc liet ke hay tu ap (ADR-168).
            OR: [
              { refunds: { none: {} } },
              ...(userId ? [{ refunds: { some: { payment: { order: { userId } } } } }] : []),
            ],
          },
          ...(normalizedCode ? [{ code: normalizedCode }] : []),
        ],
      },
      include: voucherUsageInclude,
      orderBy: { code: 'asc' },
    });
    const limitedIds = candidates
      .filter((item) => item.perUserLimit !== null)
      .map((item) => item.id);
    const [usageRows, automaticPromotion] = await Promise.all([
      userId && limitedIds.length
        ? this.prisma.voucherUsage.groupBy({
            by: ['voucherId'],
            where: { userId, voucherId: { in: limitedIds } },
            _count: { _all: true },
          })
        : [],
      this.automaticPromotion(cart, userId),
    ]);
    const usageByVoucher = new Map(usageRows.map((row) => [row.voucherId, row._count._all]));
    let metrics: Promise<CustomerMetrics> | undefined;
    const getMetrics = (id: string) => (metrics ??= this.getCustomerMetrics(id));
    const assess = (voucher: (typeof candidates)[number], amount: Decimal) =>
      this.assessVoucher(
        voucher,
        amount,
        cart.items,
        now,
        userId,
        usageByVoucher.get(voucher.id) ?? 0,
        getMetrics,
      );
    const assessments = await Promise.all(
      candidates.map(async (voucher): Promise<CartVoucherOffer> => ({
        ...(await assess(voucher, subtotal)),
        voucher: this.mapVoucherToResponse(voucher, voucher._count.usages),
      })),
    );
    const offers = assessments
      .filter((offer) => offer.voucher.status === VoucherStatus.ACTIVE)
      // ADR-238: ma chao mung chi hien (va tu ap) cho thanh vien dung duoc, hoac khi khach tu go ma.
      .filter(
        (offer) =>
          !offer.voucher.isWelcome || offer.eligible || offer.voucher.code === normalizedCode,
      )
      .sort(
        (a, b) =>
          Number(b.eligible) - Number(a.eligible) ||
          new Decimal(b.discountAmount).cmp(a.discountAmount),
      );
    // Viec 147: goi y "mua them X de giam Y". Tinh lai ma o dung muc toi thieu de khong goi y ma
    // mua them roi van vuong han muc, hang khach hay luot dung (ADR-199).
    const bestNow = Decimal.max(
      0,
      automaticPromotion?.discountAmount ?? 0,
      ...offers.filter((offer) => offer.eligible).map((offer) => offer.discountAmount),
    );
    const nudges = await Promise.all(
      offers
        .filter(
          (offer) =>
            offer.reasonCode === 'MIN_ORDER' && new Decimal(offer.missingAmount ?? 0).gt(0),
        )
        .map(async (offer): Promise<CartNextOffer | null> => {
          const voucher = candidates.find((item) => item.id === offer.voucher.id)!;
          const missing = new Decimal(offer.missingAmount!);
          const reached = await assess(voucher, subtotal.plus(missing));
          return reached.eligible && bestNow.lt(reached.discountAmount)
            ? {
                code: voucher.code,
                missingAmount: missing.toFixed(0),
                discountAmount: new Decimal(reached.discountAmount).toFixed(0),
              }
            : null;
        }),
    );
    const nextOffer =
      nudges
        .filter((item): item is CartNextOffer => item !== null)
        .sort(
          (a, b) =>
            new Decimal(a.missingAmount).cmp(b.missingAmount) ||
            new Decimal(b.discountAmount).cmp(a.discountAmount),
        )[0] ?? null;
    return {
      subtotal: cart.subtotal,
      automaticPromotion,
      offers,
      nextOffer,
      requestedVoucher: normalizedCode
        ? (assessments.find((offer) => offer.voucher.code === normalizedCode) ??
          voucherDenied('UNAVAILABLE', 'Mã giảm giá không tồn tại hoặc đã ngừng kích hoạt'))
        : null,
    };
  }

  async automaticPromotion(cart: EvaluatePromotionsDto, userId?: string, promotionId?: string) {
    if (new Decimal(cart.subtotal).lte(0)) return null;
    const offers = await this.evaluateCart(cart, userId);
    return promotionId
      ? (offers.applicablePromotions.find((offer) => offer.promotionId === promotionId) ?? null)
      : (offers.bestPromotion ?? null);
  }

  /**
   * Lay danh sach cac voucher dang ACTIVE va con hieu luc (cho khach hang xem/chon nhanh).
   * BUG-034: loc han muc su dung ngay trong SQL truoc LIMIT 20 de voucher het luot khong day voucher con luot ra ngoai.
   */
  async getAvailableVouchers(): Promise<VoucherResponse[]> {
    const now = new Date();
    const rows = await this.prisma.$queryRaw<
      Array<{
        id: string;
        code: string;
        status: VoucherStatus;
        discountType: DiscountType;
        discountValue: Decimal | string;
        maxDiscountAmount: Decimal | string | null;
        minOrderAmount: Decimal | string | null;
        categorySlug: string | null;
        usageLimit: number | null;
        perUserLimit: number | null;
        startsAt: Date | string | null;
        endsAt: Date | string | null;
        createdAt: Date | string;
        updatedAt: Date | string;
        usageCount: number;
      }>
    >`
      SELECT
        v.id,
        v.code,
        v.status,
        v.discount_type AS "discountType",
        v.discount_value AS "discountValue",
        v.max_discount_amount AS "maxDiscountAmount",
        v.min_order_amount AS "minOrderAmount",
        v.category_slug AS "categorySlug",
        v.usage_limit AS "usageLimit",
        v.per_user_limit AS "perUserLimit",
        v.starts_at AS "startsAt",
        v.ends_at AS "endsAt",
        v.created_at AS "createdAt",
        v.updated_at AS "updatedAt",
        COALESCE(u.usage_count, 0)::int AS "usageCount"
      FROM public.vouchers v
      LEFT JOIN (
        SELECT voucher_id, COUNT(*)::int AS usage_count
        FROM public.voucher_usages
        GROUP BY voucher_id
      ) u ON u.voucher_id = v.id
      WHERE v.status = 'ACTIVE'::public.voucher_status
        AND NOT EXISTS (
          SELECT 1 FROM public.refunds r WHERE r.voucher_code = v.code
        )
        AND (v.starts_at IS NULL OR v.starts_at <= ${now})
        AND (v.ends_at IS NULL OR v.ends_at >= ${now})
        AND (v.usage_limit IS NULL OR COALESCE(u.usage_count, 0) < v.usage_limit)
        -- ADR-238: ma chao mung gui qua email sau khi xac minh, khong bay o danh sach cong khai.
        AND NOT v.is_welcome
      ORDER BY v.created_at DESC, v.id DESC
      LIMIT 20
    `;

    return rows.map((row) =>
      this.mapVoucherToResponse(
        {
          id: row.id,
          code: row.code,
          status: row.status,
          discountType: row.discountType,
          discountValue: new Decimal(row.discountValue),
          maxDiscountAmount:
            row.maxDiscountAmount !== null ? new Decimal(row.maxDiscountAmount) : null,
          minOrderAmount: row.minOrderAmount !== null ? new Decimal(row.minOrderAmount) : null,
          categorySlug: row.categorySlug,
          usageLimit: row.usageLimit,
          perUserLimit: row.perUserLimit,
          startsAt: row.startsAt ? new Date(row.startsAt) : null,
          endsAt: row.endsAt ? new Date(row.endsAt) : null,
          createdAt: new Date(row.createdAt),
          updatedAt: new Date(row.updatedAt),
        },
        Number(row.usageCount ?? 0),
      ),
    );
  }

  async listExpiringVouchers(now: Date, deadline: Date) {
    const vouchers = await this.prisma.voucher.findMany({
      where: {
        status: VoucherStatus.ACTIVE,
        // ADR-243: ma chao mung chi dung cho don dau tien, khong nhac toi moi khach.
        isWelcome: false,
        // ADR-168: voucher hoan tien (HT-*) la ma rieng cho tung khach, khong phat thong bao chung.
        refunds: { none: {} },
        OR: [{ startsAt: null }, { startsAt: { lte: now } }],
        endsAt: { gt: now, lte: deadline },
      },
      select: {
        id: true,
        code: true,
        endsAt: true,
        usageLimit: true,
        perUserLimit: true,
        _count: { select: { usages: true } },
      },
    });
    return vouchers.filter(
      (voucher) => voucher.usageLimit === null || voucher._count.usages < voucher.usageLimit,
    );
  }

  async voucherUsersAtLimit(voucherId: string, limit: number | null): Promise<string[]> {
    if (limit === null) return [];
    const uses = await this.prisma.voucherUsage.groupBy({
      by: ['userId'],
      where: { voucherId, userId: { not: null } },
      having: { userId: { _count: { gte: limit } } },
    });
    return uses.flatMap(({ userId }) => (userId ? [userId] : []));
  }

  /**
   * Lay danh sach chuong trinh khuyen mai dang ACTIVE (hien thi banner / trang chu).
   */
  async getActivePromotions(): Promise<PromotionResponse[]> {
    const now = new Date();
    const promotions = await this.prisma.promotion.findMany({
      where: {
        status: PromotionStatus.ACTIVE,
        OR: [{ startsAt: null }, { startsAt: { lte: now } }],
        AND: [{ OR: [{ endsAt: null }, { endsAt: { gte: now } }] }],
      },
      orderBy: { createdAt: 'desc' },
    });

    return promotions.map((p) => this.mapPromotionToResponse(p));
  }

  /**
   * ADR-238 quyen loi 5. Don "dat bang tai khoan" bo qua don khach vua gan vao tai khoan (co dong
   * guest_orders): khach mua khong can tai khoan roi tao tai khoan o trang cam on van duoc ma vua
   * hua. Bo qua don huy va don da dung chinh ma nay (luot dung do do perUserLimit chan).
   */
  private async welcomeDenial(
    voucherId: string,
    userId: string | undefined,
    recipientPhone: string | undefined,
    db: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<VoucherEligibility | null> {
    if (!userId) {
      return voucherDenied(
        'LOGIN_REQUIRED',
        'Mã chào mừng dành cho thành viên. Đăng nhập để dùng mã cho đơn đầu tiên.',
      );
    }
    // Moi tai khoan mot lan, ke ca khi admin de trong perUserLimit.
    if ((await db.voucherUsage.count({ where: { voucherId, userId } })) > 0) {
      return voucherDenied('CUSTOMER_LIMIT', 'Bạn đã dùng mã chào mừng này.');
    }
    const placed = await db.order.count({
      where: {
        userId,
        status: { not: 'CANCELLED' },
        guestOrder: { is: null },
        NOT: { voucherUsage: { is: { voucherId } } },
      },
    });
    if (placed > 0) {
      return voucherDenied(
        'CUSTOMER_SEGMENT',
        'Mã chào mừng chỉ dùng cho đơn đầu tiên đặt bằng tài khoản.',
      );
    }
    if (recipientPhone && (await this.welcomePhoneUsed(voucherId, recipientPhone, db))) {
      return voucherDenied('PHONE_LIMIT', 'Số điện thoại nhận hàng này đã dùng mã chào mừng.');
    }
    return null;
  }

  /**
   * Ma chao mung dang chay (ADR-238): ban moi sua gan nhat neu admin bat nhieu ma. Trang quyen loi
   * chi can so tien; email chao mung can ca ma.
   */
  async welcomeVoucher(db: Prisma.TransactionClient | PrismaService = this.prisma) {
    const now = new Date();
    const voucher = await db.voucher.findFirst({
      where: {
        isWelcome: true,
        status: VoucherStatus.ACTIVE,
        refunds: { none: {} },
        AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
          { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
        ],
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      include: voucherUsageInclude,
    });
    if (!voucher) return null;
    if (voucher.usageLimit !== null && voucher._count.usages >= voucher.usageLimit) return null;
    return {
      code: voucher.code,
      discountType: voucher.discountType,
      discountValue: voucher.discountValue.toFixed(2),
      maxDiscountAmount: voucher.maxDiscountAmount?.toFixed(2) ?? null,
      minOrderAmount: voucher.minOrderAmount?.toFixed(2) ?? null,
      endsAt: voucher.endsAt?.toISOString() ?? null,
    };
  }

  private async welcomePhoneUsed(
    voucherId: string,
    recipientPhone: string,
    db: Prisma.TransactionClient | PrismaService = this.prisma,
  ) {
    return (await db.voucherUsage.count({ where: { voucherId, recipientPhone } })) > 0;
  }

  /**
   * Ghi nhan luot su dung voucher khi don hang tao thanh cong.
   * Ham nay duoc goi tu OrderModule trong transaction.
   */
  async recordVoucherUsage(
    params: {
      voucherId: string;
      orderId: string;
      userId?: string;
      discountAmount: string | Decimal;
      /** SDT nhan hang cua don; ma chao mung chan dung lai cung SDT duoi khoa dong voucher. */
      recipientPhone?: string | null;
    },
    tx?: Prisma.TransactionClient,
  ) {
    const execute = async (db: Prisma.TransactionClient) => {
      const vouchers = await db.$queryRaw<
        Array<{
          id: string;
          code: string;
          refundVoucher: boolean;
          discountValue: string;
          status: string;
          usageLimit: number | null;
          perUserLimit: number | null;
          startsAt: Date | null;
          endsAt: Date | null;
          isWelcome: boolean;
        }>
      >`
        SELECT
          "id"::text AS "id",
          "code",
          EXISTS (SELECT 1 FROM refunds r WHERE r.voucher_code = vouchers.code) AS "refundVoucher",
          discount_value::text AS "discountValue",
          "status"::text AS "status",
          "usage_limit" AS "usageLimit",
          "per_user_limit" AS "perUserLimit",
          "starts_at" AS "startsAt",
          "ends_at" AS "endsAt",
          "is_welcome" AS "isWelcome"
        FROM "vouchers"
        WHERE "id" = ${params.voucherId}::uuid
        FOR UPDATE
      `;

      const voucher = vouchers[0];
      if (!voucher) {
        throw new NotFoundException('Không tìm thấy mã giảm giá');
      }

      if (voucher.refundVoucher) {
        await this.checkRefundOwner(voucher.code, params.userId, db);
        if (!new Decimal(params.discountAmount).eq(voucher.discountValue))
          throw new BadRequestException('Cần dùng hết giá trị voucher hoàn tiền.');
      }
      if (voucher.status !== 'ACTIVE') {
        throw new BadRequestException('Mã giảm giá hiện không khả dụng');
      }

      const now = new Date();
      if (voucher.startsAt && now < voucher.startsAt) {
        throw new BadRequestException('Mã giảm giá chưa đến ngày bắt đầu có hiệu lực');
      }
      if (voucher.endsAt && now > voucher.endsAt) {
        throw new BadRequestException('Mã giảm giá đã hết thời hạn sử dụng');
      }

      if (voucher.usageLimit !== null && voucher.usageLimit !== undefined) {
        const totalUsages = await db.voucherUsage.count({
          where: { voucherId: params.voucherId },
        });
        if (totalUsages >= voucher.usageLimit) {
          throw new BadRequestException('Mã giảm giá đã hết lượt sử dụng trên hệ thống');
        }
      }

      if (params.userId && voucher.perUserLimit !== null && voucher.perUserLimit !== undefined) {
        const userUsages = await db.voucherUsage.count({
          where: {
            voucherId: params.voucherId,
            userId: params.userId,
          },
        });
        if (userUsages >= voucher.perUserLimit) {
          throw new BadRequestException('Bạn đã dùng hết số lượt cho phép của mã giảm giá này');
        }
      }

      // Hai tai khoan cung SDT dat cung luc: khoa FOR UPDATE o tren xep hang hai luot, luot sau thay
      // dong cua luot truoc.
      if (
        voucher.isWelcome &&
        params.recipientPhone &&
        (await this.welcomePhoneUsed(params.voucherId, params.recipientPhone, db))
      ) {
        throw new BadRequestException('Số điện thoại nhận hàng này đã dùng mã chào mừng.');
      }

      return db.voucherUsage.create({
        data: {
          voucherId: params.voucherId,
          orderId: params.orderId,
          userId: params.userId ?? null,
          discountAmount: new Decimal(params.discountAmount),
          recipientPhone: params.recipientPhone ?? null,
        },
      });
    };

    if (tx) {
      return execute(tx);
    }
    return this.prisma.$transaction((innerTx) => execute(innerTx));
  }

  /**
   * Giai phong luot dung voucher khi don hang bi huy (ADR-025, Open decision T6).
   */
  async releaseVoucherUsage(orderId: string, tx?: Prisma.TransactionClient) {
    const db = tx ?? this.prisma;
    return db.voucherUsage.deleteMany({
      where: { orderId },
    });
  }

  // ================= ADMIN: QUẢN LÝ VOUCHER (UC-10.2) =================

  async listVouchers(query: ListVouchersQuery): Promise<VoucherListResponse> {
    const where: Prisma.VoucherWhereInput = {};

    if (query.status) {
      where.status = query.status;
    }

    if (query.search) {
      where.code = {
        contains: query.search.trim().toUpperCase(),
      };
    }

    const { total, vouchers } = await this.prisma.$transaction(
      async (tx) => {
        const [total, vouchers] = await Promise.all([
          tx.voucher.count({ where }),
          tx.voucher.findMany({
            where,
            skip: skipOf(query),
            take: query.pageSize,
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            include: {
              _count: {
                select: { usages: true },
              },
            },
          }),
        ]);
        return { total, vouchers };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );

    const items = vouchers.map((v) => this.mapVoucherToResponse(v, v._count.usages));
    return toPage(items, total, query);
  }

  async getVoucherById(id: string): Promise<VoucherResponse> {
    const voucher = await this.prisma.voucher.findUnique({
      where: { id },
      include: {
        _count: {
          select: { usages: true },
        },
      },
    });

    if (!voucher) {
      throw new NotFoundException('Không tìm thấy mã giảm giá');
    }

    return this.mapVoucherToResponse(voucher, voucher._count.usages);
  }

  async createVoucher(dto: CreateVoucherDto): Promise<VoucherResponse> {
    const normalizedCode = dto.code.trim().toUpperCase();

    const existing = await this.prisma.voucher.findUnique({
      where: { code: normalizedCode },
    });

    if (existing) {
      throw new ConflictException(`Mã giảm giá ${normalizedCode} đã tồn tại trong hệ thống`);
    }

    const discountValue = new Decimal(dto.discountValue);
    if (discountValue.lte(0)) {
      throw new BadRequestException('Giá trị giảm phải lớn hơn 0');
    }

    if (dto.discountType === DiscountType.PERCENTAGE && discountValue.gt(100)) {
      throw new BadRequestException('Giá trị phần trăm giảm giá không thể vượt quá 100%');
    }

    let maxDiscountAmount: Decimal | null = null;
    if (dto.maxDiscountAmount !== undefined && dto.maxDiscountAmount !== null) {
      maxDiscountAmount = new Decimal(dto.maxDiscountAmount);
      if (maxDiscountAmount.lte(0)) {
        throw new BadRequestException('Mức giảm tối đa phải lớn hơn 0');
      }
    }

    let minOrderAmount: Decimal | null = null;
    if (dto.minOrderAmount !== undefined && dto.minOrderAmount !== null) {
      minOrderAmount = new Decimal(dto.minOrderAmount);
      if (minOrderAmount.lt(0)) {
        throw new BadRequestException('Giá trị đơn tối thiểu không được âm');
      }
    }

    if (dto.startsAt && dto.endsAt && new Date(dto.endsAt) <= new Date(dto.startsAt)) {
      throw new BadRequestException('Thời gian kết thúc phải sau thời gian bắt đầu');
    }

    try {
      const voucher = await this.prisma.voucher.create({
        data: {
          code: normalizedCode,
          status: dto.status ?? VoucherStatus.ACTIVE,
          discountType: dto.discountType,
          discountValue,
          maxDiscountAmount,
          minOrderAmount,
          categorySlug: dto.categorySlug,
          usageLimit: dto.usageLimit ?? null,
          perUserLimit: dto.perUserLimit ?? null,
          isWelcome: dto.isWelcome ?? false,
          startsAt: dto.startsAt ? new Date(dto.startsAt) : null,
          endsAt: dto.endsAt ? new Date(dto.endsAt) : null,
        },
        include: {
          _count: {
            select: { usages: true },
          },
        },
      });

      return this.mapVoucherToResponse(voucher, voucher._count.usages);
    } catch (err: unknown) {
      const errorObj =
        typeof err === 'object' && err !== null ? (err as Record<string, unknown>) : null;
      if (
        errorObj?.code === 'P2002' ||
        (typeof errorObj?.message === 'string' && errorObj.message.includes('Unique constraint'))
      ) {
        throw new ConflictException(`Mã giảm giá ${normalizedCode} đã tồn tại trong hệ thống`);
      }
      throw err;
    }
  }

  async updateVoucher(id: string, dto: UpdateVoucherDto): Promise<VoucherResponse> {
    return this.prisma.$transaction(async (tx) => {
      const existing: (VoucherLockedRow & { _count?: { usages: number } }) | null =
        '$queryRaw' in tx && typeof tx.$queryRaw === 'function'
          ? await lockVoucher(tx as Parameters<typeof lockVoucher>[0], id)
          : await tx.voucher.findUnique({
              where: { id },
              include: {
                _count: {
                  select: { usages: true },
                },
              },
            });

      if (!existing) {
        throw new NotFoundException('Không tìm thấy mã giảm giá');
      }

      const currentIso = toIsoString(existing.updatedAt);

      if (dto.expectedUpdatedAt !== undefined) {
        if (currentIso !== dto.expectedUpdatedAt) {
          throw new ConflictException(
            'Mã giảm giá đã được thay đổi trên máy chủ. Tải lại và xác nhận lại.',
          );
        }
      }

      let normalizedCode: string | undefined = undefined;
      if (dto.code) {
        normalizedCode = dto.code.trim().toUpperCase();
        if (normalizedCode !== existing.code) {
          const dup = await tx.voucher.findUnique({ where: { code: normalizedCode } });
          if (dup) {
            throw new ConflictException({
              error: 'VOUCHER_CODE_EXISTS',
              message: `Mã giảm giá ${normalizedCode} đã tồn tại`,
            });
          }
        }
      }

      const mergedDiscountType = dto.discountType ?? existing.discountType;
      const mergedDiscountValue =
        dto.discountValue !== undefined
          ? new Decimal(dto.discountValue)
          : new Decimal(existing.discountValue);

      if (mergedDiscountValue.lte(0)) {
        throw new BadRequestException('Giá trị giảm phải lớn hơn 0');
      }
      if (mergedDiscountType === DiscountType.PERCENTAGE && mergedDiscountValue.gt(100)) {
        throw new BadRequestException('Giá trị phần trăm không thể vượt quá 100%');
      }

      let mergedMaxDiscountAmount = existing.maxDiscountAmount
        ? new Decimal(existing.maxDiscountAmount)
        : null;
      if (dto.maxDiscountAmount !== undefined) {
        mergedMaxDiscountAmount = dto.maxDiscountAmount ? new Decimal(dto.maxDiscountAmount) : null;
      }
      if (mergedMaxDiscountAmount && mergedMaxDiscountAmount.lte(0)) {
        throw new BadRequestException('Mức giảm tối đa phải lớn hơn 0');
      }

      let mergedMinOrderAmount = existing.minOrderAmount
        ? new Decimal(existing.minOrderAmount)
        : null;
      if (dto.minOrderAmount !== undefined) {
        mergedMinOrderAmount = dto.minOrderAmount ? new Decimal(dto.minOrderAmount) : null;
      }
      if (mergedMinOrderAmount && mergedMinOrderAmount.lt(0)) {
        throw new BadRequestException('Giá trị đơn tối thiểu không được âm');
      }

      const mergedStartsAt =
        dto.startsAt !== undefined
          ? dto.startsAt
            ? new Date(dto.startsAt)
            : null
          : existing.startsAt
            ? new Date(existing.startsAt)
            : null;
      const mergedEndsAt =
        dto.endsAt !== undefined
          ? dto.endsAt
            ? new Date(dto.endsAt)
            : null
          : existing.endsAt
            ? new Date(existing.endsAt)
            : null;
      if (mergedStartsAt && mergedEndsAt && mergedEndsAt <= mergedStartsAt) {
        throw new BadRequestException('Thời gian kết thúc phải sau thời gian bắt đầu');
      }

      const targetStatus = dto.status ?? existing.status;
      const targetUsageLimit = dto.usageLimit !== undefined ? dto.usageLimit : existing.usageLimit;
      const targetPerUserLimit =
        dto.perUserLimit !== undefined ? dto.perUserLimit : existing.perUserLimit;

      // No-op check
      const codeMatches = !normalizedCode || normalizedCode === existing.code;
      const statusMatches = targetStatus === existing.status;
      const typeMatches = mergedDiscountType === existing.discountType;
      const valueMatches = mergedDiscountValue.eq(new Decimal(existing.discountValue));
      const maxMatches =
        (mergedMaxDiscountAmount === null && existing.maxDiscountAmount === null) ||
        (mergedMaxDiscountAmount !== null &&
          existing.maxDiscountAmount !== null &&
          mergedMaxDiscountAmount.eq(new Decimal(existing.maxDiscountAmount)));
      const minMatches =
        (mergedMinOrderAmount === null && existing.minOrderAmount === null) ||
        (mergedMinOrderAmount !== null &&
          existing.minOrderAmount !== null &&
          mergedMinOrderAmount.eq(new Decimal(existing.minOrderAmount)));
      const usageLimitMatches = targetUsageLimit === existing.usageLimit;
      const perUserMatches = targetPerUserLimit === existing.perUserLimit;
      const startsMatches =
        (mergedStartsAt === null && existing.startsAt === null) ||
        (mergedStartsAt !== null &&
          existing.startsAt !== null &&
          mergedStartsAt.getTime() === new Date(existing.startsAt).getTime());
      const endsMatches =
        (mergedEndsAt === null && existing.endsAt === null) ||
        (mergedEndsAt !== null &&
          existing.endsAt !== null &&
          mergedEndsAt.getTime() === new Date(existing.endsAt).getTime());

      const usagesCount =
        existing._count?.usages ?? (await tx.voucherUsage.count({ where: { voucherId: id } }));

      if (
        codeMatches &&
        statusMatches &&
        typeMatches &&
        valueMatches &&
        maxMatches &&
        minMatches &&
        (dto.categorySlug === undefined || dto.categorySlug === existing.categorySlug) &&
        usageLimitMatches &&
        perUserMatches &&
        (dto.isWelcome === undefined || dto.isWelcome === existing.isWelcome) &&
        startsMatches &&
        endsMatches
      ) {
        return this.mapVoucherToResponse(existing, usagesCount);
      }

      // Monotonic update
      const existingTime = existing.updatedAt ? new Date(existing.updatedAt).getTime() : Date.now();
      const monotonicDate = new Date(Math.max(Date.now(), existingTime + 1));

      const data: Prisma.VoucherUpdateInput = {
        updatedAt: monotonicDate,
      };
      if (dto.code) data.code = normalizedCode;
      if (dto.status) data.status = targetStatus;
      if (dto.discountType) data.discountType = mergedDiscountType;
      if (dto.discountValue !== undefined) data.discountValue = mergedDiscountValue;
      if (dto.maxDiscountAmount !== undefined) data.maxDiscountAmount = mergedMaxDiscountAmount;
      if (dto.minOrderAmount !== undefined) data.minOrderAmount = mergedMinOrderAmount;
      if (dto.categorySlug !== undefined) data.categorySlug = dto.categorySlug;
      if (dto.usageLimit !== undefined) data.usageLimit = targetUsageLimit ?? null;
      if (dto.perUserLimit !== undefined) data.perUserLimit = targetPerUserLimit ?? null;
      if (dto.isWelcome !== undefined) data.isWelcome = dto.isWelcome;
      if (dto.startsAt !== undefined) data.startsAt = mergedStartsAt;
      if (dto.endsAt !== undefined) data.endsAt = mergedEndsAt;

      try {
        const updated = await tx.voucher.update({
          where: { id },
          data,
          include: {
            _count: {
              select: { usages: true },
            },
          },
        });

        return this.mapVoucherToResponse(updated, updated._count.usages);
      } catch (err: unknown) {
        const errorObj =
          typeof err === 'object' && err !== null ? (err as Record<string, unknown>) : null;
        if (
          errorObj?.code === 'P2002' ||
          (typeof errorObj?.message === 'string' && errorObj.message.includes('Unique constraint'))
        ) {
          throw new ConflictException(`Mã giảm giá ${normalizedCode ?? dto.code} đã tồn tại`);
        }
        throw err;
      }
    });
  }

  async deleteVoucher(id: string): Promise<{ ok: boolean; message: string }> {
    const deactivateMessage =
      'Mã giảm giá đã có lượt sử dụng hoặc gắn giao dịch hoàn tiền, hệ thống đã chuyển trạng thái sang ngưng hoạt động (INACTIVE) để bảo vệ toàn vẹn dữ liệu.';
    // BUG-037: goi transaction + lockVoucher (FOR UPDATE) de chan TOCTOU giua dem luot/hoan tien va xoa.
    // Neu van dinh P2003 (vi pham khoa ngoai), transaction hien tai tren Postgres da o trang thai aborted
    // (25P02), nen nhanh fallback chuyen INACTIVE bat buoc chay trong mot transaction moi o ngoai.
    try {
      return await this.prisma.$transaction(async (tx) => {
        const locked = await lockVoucher(tx, id);
        if (!locked) {
          throw new NotFoundException('Không tìm thấy mã giảm giá');
        }

        const [usagesCount, refundsCount] = await Promise.all([
          tx.voucherUsage.count({ where: { voucherId: id } }),
          tx.refund.count({ where: { voucherCode: locked.code } }),
        ]);
        if (usagesCount > 0 || refundsCount > 0) {
          await tx.voucher.update({
            where: { id },
            data: { status: VoucherStatus.INACTIVE },
          });
          return { ok: true, message: deactivateMessage };
        }

        await tx.voucher.delete({ where: { id } });
        return { ok: true, message: 'Đã xóa mã giảm giá thành công' };
      });
    } catch (err: unknown) {
      const errorObj =
        typeof err === 'object' && err !== null ? (err as Record<string, unknown>) : null;
      if (errorObj?.code === 'P2003') {
        return this.prisma.$transaction(async (tx) => {
          const locked = await lockVoucher(tx, id);
          if (!locked) {
            throw new NotFoundException('Không tìm thấy mã giảm giá');
          }
          await tx.voucher.update({
            where: { id },
            data: { status: VoucherStatus.INACTIVE },
          });
          return { ok: true, message: deactivateMessage };
        });
      }
      throw err;
    }
  }

  // ================= ADMIN: QUẢN LÝ CHƯƠNG TRÌNH KM (UC-10.1) =================

  async listPromotions(query: ListPromotionsQuery): Promise<PromotionListResponse> {
    return this.prisma.$transaction(
      async (tx) => {
        const [total, promotions] = await Promise.all([
          tx.promotion.count(),
          tx.promotion.findMany({
            skip: skipOf(query),
            take: query.pageSize,
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          }),
        ]);

        const items = promotions.map((p) => this.mapPromotionToResponse(p));
        return toPage(items, total, query);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async createPromotion(dto: CreatePromotionDto): Promise<PromotionResponse> {
    const discountValue = new Decimal(dto.discountValue);
    if (discountValue.lte(0)) {
      throw new BadRequestException('Giá trị giảm phải lớn hơn 0');
    }

    if (dto.discountType === DiscountType.PERCENTAGE && discountValue.gt(100)) {
      throw new BadRequestException('Giá trị phần trăm không thể vượt quá 100%');
    }

    let maxDiscountAmount: Decimal | null = null;
    if (dto.maxDiscountAmount !== undefined && dto.maxDiscountAmount !== null) {
      maxDiscountAmount = new Decimal(dto.maxDiscountAmount);
      if (maxDiscountAmount.lte(0)) {
        throw new BadRequestException('Mức giảm tối đa phải lớn hơn 0');
      }
    }

    let minOrderAmount: Decimal | null = null;
    if (dto.minOrderAmount !== undefined && dto.minOrderAmount !== null) {
      minOrderAmount = new Decimal(dto.minOrderAmount);
      if (minOrderAmount.lt(0)) {
        throw new BadRequestException('Giá trị đơn tối thiểu không được âm');
      }
    }

    if (dto.startsAt && dto.endsAt && new Date(dto.endsAt) <= new Date(dto.startsAt)) {
      throw new BadRequestException('Thời gian kết thúc phải sau thời gian bắt đầu');
    }

    const conditionsError = validatePromotionConditions(dto.conditions);
    if (conditionsError) {
      throw new BadRequestException(conditionsError);
    }

    const trimmedName = dto.name.trim();

    const runCreate = async () => {
      return this.prisma.$transaction(async (tx) => {
        if (dto.id) {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${dto.id}))`;

          const existing = await tx.promotion.findUnique({ where: { id: dto.id } });
          if (existing) {
            if (
              this.doesPromotionMatchPayload(
                existing,
                dto,
                trimmedName,
                discountValue,
                maxDiscountAmount,
                minOrderAmount,
              )
            ) {
              return this.mapPromotionToResponse(existing);
            }
            throw new ConflictException(
              'Mã định danh chương trình khuyến mãi đã tồn tại với nội dung khác.',
            );
          }
        }

        const promotion = await tx.promotion.create({
          data: {
            ...(dto.id ? { id: dto.id } : {}),
            name: trimmedName,
            discountType: dto.discountType,
            discountValue,
            maxDiscountAmount,
            minOrderAmount,
            conditions: (dto.conditions as Prisma.InputJsonValue) ?? Prisma.JsonNull,
            status: dto.status ?? PromotionStatus.ACTIVE,
            startsAt: dto.startsAt ? new Date(dto.startsAt) : null,
            endsAt: dto.endsAt ? new Date(dto.endsAt) : null,
          },
        });

        return this.mapPromotionToResponse(promotion);
      });
    };

    try {
      return await runCreate();
    } catch (err: unknown) {
      const errorObj =
        typeof err === 'object' && err !== null ? (err as Record<string, unknown>) : null;
      const isUniqueError =
        errorObj?.code === 'P2002' ||
        (typeof errorObj?.message === 'string' && errorObj.message.includes('Unique constraint'));

      if (dto.id && isUniqueError) {
        // Query committed row outside aborted transaction
        const existing = await this.prisma.promotion.findUnique({ where: { id: dto.id } });
        if (existing) {
          if (
            this.doesPromotionMatchPayload(
              existing,
              dto,
              trimmedName,
              discountValue,
              maxDiscountAmount,
              minOrderAmount,
            )
          ) {
            return this.mapPromotionToResponse(existing);
          }
          throw new ConflictException(
            'Mã định danh chương trình khuyến mãi đã tồn tại với nội dung khác.',
          );
        }
      }

      throw err;
    }
  }

  private doesPromotionMatchPayload(
    existing: {
      name: string;
      discountType: DiscountType;
      discountValue: Decimal;
      maxDiscountAmount: Decimal | null;
      minOrderAmount: Decimal | null;
      conditions: Prisma.JsonValue | null;
      status: PromotionStatus;
      startsAt: Date | null;
      endsAt: Date | null;
    },
    dto: CreatePromotionDto,
    trimmedName: string,
    discountValue: Decimal,
    maxDiscountAmount: Decimal | null,
    minOrderAmount: Decimal | null,
  ): boolean {
    if (existing.name !== trimmedName) return false;
    if (existing.discountType !== dto.discountType) return false;
    if (!existing.discountValue.equals(discountValue)) return false;

    if (existing.maxDiscountAmount === null && maxDiscountAmount !== null) return false;
    if (existing.maxDiscountAmount !== null && maxDiscountAmount === null) return false;
    if (
      existing.maxDiscountAmount !== null &&
      maxDiscountAmount !== null &&
      !existing.maxDiscountAmount.equals(maxDiscountAmount)
    ) {
      return false;
    }

    if (existing.minOrderAmount === null && minOrderAmount !== null) return false;
    if (existing.minOrderAmount !== null && minOrderAmount === null) return false;
    if (
      existing.minOrderAmount !== null &&
      minOrderAmount !== null &&
      !existing.minOrderAmount.equals(minOrderAmount)
    ) {
      return false;
    }

    const expectedStatus = dto.status ?? PromotionStatus.ACTIVE;
    if (existing.status !== expectedStatus) return false;

    const existingStartsAt = existing.startsAt ? existing.startsAt.getTime() : null;
    const dtoStartsAt = dto.startsAt ? new Date(dto.startsAt).getTime() : null;
    if (existingStartsAt !== dtoStartsAt) return false;

    const existingEndsAt = existing.endsAt ? existing.endsAt.getTime() : null;
    const dtoEndsAt = dto.endsAt ? new Date(dto.endsAt).getTime() : null;
    if (existingEndsAt !== dtoEndsAt) return false;

    // BUG-040: so sanh sau JSON khong phu thuoc thu tu key do PostgreSQL jsonb sap xep lai.
    if (!this.areJsonEqual(existing.conditions, dto.conditions)) {
      return false;
    }

    return true;
  }

  private areJsonEqual(left: unknown, right: unknown): boolean {
    const normalize = (value: unknown): unknown =>
      value === undefined || value === null ? null : JSON.parse(JSON.stringify(value));
    return isDeepStrictEqual(normalize(left), normalize(right));
  }

  async updatePromotion(id: string, dto: UpdatePromotionDto): Promise<PromotionResponse> {
    return this.prisma.$transaction(async (tx) => {
      const locked = await lockPromotion(tx, id);
      if (!locked) {
        throw new NotFoundException('Không tìm thấy chương trình khuyến mãi');
      }

      const existing = await tx.promotion.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundException('Không tìm thấy chương trình khuyến mãi');
      }

      if (isComplexConditions(existing.conditions)) {
        if (dto.conditions !== undefined) {
          throw new BadRequestException(
            'Chương trình khuyến mãi có cấu hình phức tạp (chỉ xem), không thể sửa hoặc xóa điều kiện.',
          );
        }
        if (dto.status !== undefined && dto.status !== existing.status) {
          throw new BadRequestException(
            'Chương trình khuyến mãi có cấu hình phức tạp (chỉ xem), không thể thay đổi trạng thái.',
          );
        }
      }

      if (dto.conditions !== undefined) {
        const conditionsError = validatePromotionConditions(dto.conditions);
        if (conditionsError) {
          throw new BadRequestException(conditionsError);
        }
      }

      if (dto.expectedUpdatedAt !== undefined) {
        const existingIso = existing.updatedAt.toISOString();
        if (existingIso !== dto.expectedUpdatedAt) {
          throw new ConflictException(
            'Dữ liệu chương trình khuyến mãi đã bị thay đổi bởi phiên làm việc khác. Vui lòng tải lại trước khi cập nhật.',
          );
        }
      }

      const mergedDiscountType = dto.discountType ?? existing.discountType;
      const mergedDiscountValue =
        dto.discountValue !== undefined ? new Decimal(dto.discountValue) : existing.discountValue;

      if (mergedDiscountValue.lte(0)) {
        throw new BadRequestException('Giá trị giảm phải lớn hơn 0');
      }
      if (mergedDiscountType === DiscountType.PERCENTAGE && mergedDiscountValue.gt(100)) {
        throw new BadRequestException('Giá trị phần trăm không thể vượt quá 100%');
      }

      let mergedMaxDiscountAmount = existing.maxDiscountAmount;
      if (dto.maxDiscountAmount !== undefined) {
        mergedMaxDiscountAmount = dto.maxDiscountAmount ? new Decimal(dto.maxDiscountAmount) : null;
      }
      if (mergedMaxDiscountAmount && mergedMaxDiscountAmount.lte(0)) {
        throw new BadRequestException('Mức giảm tối đa phải lớn hơn 0');
      }

      let mergedMinOrderAmount = existing.minOrderAmount;
      if (dto.minOrderAmount !== undefined) {
        mergedMinOrderAmount = dto.minOrderAmount ? new Decimal(dto.minOrderAmount) : null;
      }
      if (mergedMinOrderAmount && mergedMinOrderAmount.lt(0)) {
        throw new BadRequestException('Giá trị đơn tối thiểu không được âm');
      }

      const mergedStartsAt =
        dto.startsAt !== undefined
          ? dto.startsAt
            ? new Date(dto.startsAt)
            : null
          : existing.startsAt;
      const mergedEndsAt =
        dto.endsAt !== undefined ? (dto.endsAt ? new Date(dto.endsAt) : null) : existing.endsAt;
      if (mergedStartsAt && mergedEndsAt && mergedEndsAt <= mergedStartsAt) {
        throw new BadRequestException('Thời gian kết thúc phải sau thời gian bắt đầu');
      }

      // Kiểm tra no-op (không có trường nào thay đổi giá trị)
      let isNoOp = true;
      if (dto.name !== undefined && dto.name.trim() !== existing.name) isNoOp = false;
      if (dto.discountType !== undefined && dto.discountType !== existing.discountType)
        isNoOp = false;
      if (
        dto.discountValue !== undefined &&
        !new Decimal(dto.discountValue).equals(existing.discountValue)
      ) {
        isNoOp = false;
      }
      if (dto.maxDiscountAmount !== undefined) {
        if (existing.maxDiscountAmount === null && dto.maxDiscountAmount !== null) isNoOp = false;
        else if (existing.maxDiscountAmount !== null && dto.maxDiscountAmount === null)
          isNoOp = false;
        else if (
          existing.maxDiscountAmount !== null &&
          dto.maxDiscountAmount !== null &&
          !existing.maxDiscountAmount.equals(new Decimal(dto.maxDiscountAmount))
        ) {
          isNoOp = false;
        }
      }
      if (dto.minOrderAmount !== undefined) {
        if (existing.minOrderAmount === null && dto.minOrderAmount !== null) isNoOp = false;
        else if (existing.minOrderAmount !== null && dto.minOrderAmount === null) isNoOp = false;
        else if (
          existing.minOrderAmount !== null &&
          dto.minOrderAmount !== null &&
          !existing.minOrderAmount.equals(new Decimal(dto.minOrderAmount))
        ) {
          isNoOp = false;
        }
      }
      if (dto.status !== undefined && dto.status !== existing.status) isNoOp = false;
      if (dto.startsAt !== undefined) {
        const t1 = existing.startsAt ? existing.startsAt.getTime() : null;
        const t2 = dto.startsAt ? new Date(dto.startsAt).getTime() : null;
        if (t1 !== t2) isNoOp = false;
      }
      if (dto.endsAt !== undefined) {
        const t1 = existing.endsAt ? existing.endsAt.getTime() : null;
        const t2 = dto.endsAt ? new Date(dto.endsAt).getTime() : null;
        if (t1 !== t2) isNoOp = false;
      }
      if (dto.conditions !== undefined) {
        if (!this.areJsonEqual(dto.conditions, existing.conditions)) {
          isNoOp = false;
        }
      }

      if (isNoOp) {
        return this.mapPromotionToResponse(existing);
      }

      const existingTime = existing.updatedAt.getTime();
      const monotonicUpdatedAt = new Date(Math.max(Date.now(), existingTime + 1));

      const data: Prisma.PromotionUpdateInput = {
        updatedAt: monotonicUpdatedAt,
      };
      if (dto.name !== undefined) data.name = dto.name.trim();
      if (dto.status !== undefined) data.status = dto.status;
      if (dto.discountType !== undefined) data.discountType = dto.discountType;
      if (dto.discountValue !== undefined) data.discountValue = mergedDiscountValue;
      if (dto.maxDiscountAmount !== undefined) data.maxDiscountAmount = mergedMaxDiscountAmount;
      if (dto.minOrderAmount !== undefined) data.minOrderAmount = mergedMinOrderAmount;
      if (dto.conditions !== undefined) {
        data.conditions = (dto.conditions as Prisma.InputJsonValue) ?? Prisma.JsonNull;
      }
      if (dto.startsAt !== undefined) data.startsAt = mergedStartsAt;
      if (dto.endsAt !== undefined) data.endsAt = mergedEndsAt;

      const updated = await tx.promotion.update({
        where: { id },
        data,
      });

      return this.mapPromotionToResponse(updated);
    });
  }

  async getPromotionById(id: string): Promise<PromotionResponse> {
    const promo = await this.prisma.promotion.findUnique({ where: { id } });
    if (!promo) {
      throw new NotFoundException('Không tìm thấy chương trình khuyến mãi');
    }
    return this.mapPromotionToResponse(promo);
  }

  async deletePromotion(id: string): Promise<{ ok: boolean; message: string }> {
    return this.prisma.$transaction(async (tx) => {
      const locked = await lockPromotion(tx, id);
      if (!locked) {
        throw new NotFoundException('Không tìm thấy chương trình khuyến mãi');
      }
      const promo = await tx.promotion.findUnique({ where: { id } });
      if (!promo) {
        throw new NotFoundException('Không tìm thấy chương trình khuyến mãi');
      }
      await tx.promotion.update({
        where: { id },
        data: { status: PromotionStatus.INACTIVE },
      });
      return {
        ok: true,
        message: 'Đã chuyển trạng thái chương trình khuyến mãi sang ngưng hoạt động (INACTIVE)',
      };
    });
  }

  /**
   * Tính toán các chỉ số khách hàng phục vụ phân khúc (NEW, VIP, LOYAL).
   * - `isNewCustomer` (BUG-027): tính trên mọi đơn chưa hủy/chưa hoàn toàn bộ (gồm cả PENDING_PAYMENT,
   *   PENDING_CONFIRMATION, PAYMENT_REVIEW) để không lạm dụng ưu đãi khách mới trên nhiều đơn COD chờ.
   * - `orderCount` & `totalSpent` (VIP/LOYAL): giữ nguyên chỉ tính trên đơn đã xác nhận/đang giao/đã giao.
   */
  async getCustomerMetrics(userId: string): Promise<CustomerMetrics> {
    const confirmedStatuses = [
      OrderStatus.CONFIRMED,
      OrderStatus.PROCESSING,
      OrderStatus.SHIPPED,
      OrderStatus.DELIVERED,
    ];
    const [orderCount, nonCancelledOrderCount, sumAggregate] = await Promise.all([
      this.prisma.order.count({
        where: {
          userId,
          status: { in: confirmedStatuses },
        },
      }),
      this.prisma.order.count({
        where: {
          userId,
          status: {
            notIn: [OrderStatus.CANCELLED, OrderStatus.REFUNDED],
          },
        },
      }),
      this.prisma.order.aggregate({
        where: {
          userId,
          status: { in: confirmedStatuses },
        },
        _sum: {
          totalAmount: true,
        },
      }),
    ]);

    const totalSpent = sumAggregate._sum.totalAmount ?? new Decimal(0);
    const isNewCustomer = nonCancelledOrderCount === 0;
    const isVipCustomer = totalSpent.gte(2_000_000) || orderCount >= 3;

    return {
      orderCount,
      totalSpent,
      isNewCustomer,
      isVipCustomer,
    };
  }

  /**
   * Đánh giá toàn bộ chương trình khuyến mãi động khả dụng cho giỏ hàng.
   */
  async evaluateCart(
    dto: EvaluatePromotionsDto,
    userId?: string,
  ): Promise<EvaluatePromotionsResponse> {
    const subtotal = new Decimal(dto.subtotal);
    if (subtotal.lte(0)) {
      throw new BadRequestException('Giá trị giỏ hàng phải lớn hơn 0 để tính toán khuyến mãi');
    }

    const now = new Date();
    let customerMetrics: CustomerMetrics | undefined;
    if (userId) {
      customerMetrics = await this.getCustomerMetrics(userId);
    }

    const context: PromotionContext = {
      userId,
      subtotal,
      items: dto.items?.map((item) => ({
        variantId: item.variantId,
        categorySlug: item.categorySlug,
        parentCategorySlug: item.parentCategorySlug,
        price: new Decimal(item.price),
        quantity: item.quantity,
      })),
      now,
      customerMetrics,
    };

    const activePromotions = await this.prisma.promotion.findMany({
      where: {
        status: PromotionStatus.ACTIVE,
        OR: [{ startsAt: null }, { startsAt: { lte: now } }],
        AND: [{ OR: [{ endsAt: null }, { endsAt: { gte: now } }] }],
      },
      orderBy: { createdAt: 'desc' },
    });

    const applicablePromotions: EvaluatedPromotionItem[] = [];

    for (const promo of activePromotions) {
      try {
        const evalResult = await this.evaluator.evaluateCandidate(
          {
            id: promo.id,
            name: promo.name,
            discountType: promo.discountType,
            discountValue: promo.discountValue,
            maxDiscountAmount: promo.maxDiscountAmount,
            minOrderAmount: promo.minOrderAmount,
            conditions: promo.conditions as Record<string, unknown> | null,
          },
          context,
        );

        if (evalResult.eligible && evalResult.evaluated) {
          applicablePromotions.push({
            promotionId: evalResult.evaluated.promotionId,
            name: evalResult.evaluated.name,
            discountType: evalResult.evaluated.discountType,
            discountAmount: evalResult.evaluated.discountAmount.toDecimalPlaces(2).toString(),
            finalAmount: evalResult.evaluated.finalAmount.toDecimalPlaces(2).toString(),
            breakdown: evalResult.evaluated.breakdown,
          });
        }
      } catch (error) {
        // BUG-028: co lap loi cua tung chuong trinh co cau hinh JSONB hong, khong lam 500 evaluate/checkout.
        this.logger.warn(
          `Bỏ qua khuyến mãi ${promo.id} do lỗi cấu hình điều kiện: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    let bestPromotion: EvaluatedPromotionItem | null = null;
    if (applicablePromotions.length > 0) {
      bestPromotion = applicablePromotions.reduce((prev, curr) =>
        new Decimal(curr.discountAmount).gt(new Decimal(prev.discountAmount)) ? curr : prev,
      );
    }

    return {
      subtotal: subtotal.toFixed(0),
      applicablePromotions,
      bestPromotion,
    };
  }

  // ================= HELPER FORMATTERS =================

  private mapVoucherToResponse(
    v: {
      id: string;
      code: string;
      status: VoucherStatus;
      discountType: DiscountType;
      discountValue: Decimal;
      maxDiscountAmount: Decimal | null;
      minOrderAmount: Decimal | null;
      categorySlug?: string | null;
      usageLimit: number | null;
      perUserLimit: number | null;
      isWelcome?: boolean;
      startsAt: Date | null;
      endsAt: Date | null;
      createdAt: Date;
      updatedAt: Date;
    },
    usageCount = 0,
  ): VoucherResponse {
    return {
      id: v.id,
      code: v.code,
      status: v.status,
      discountType: v.discountType,
      discountValue: v.discountValue.toFixed(2),
      maxDiscountAmount: v.maxDiscountAmount ? v.maxDiscountAmount.toFixed(2) : null,
      minOrderAmount: v.minOrderAmount ? v.minOrderAmount.toFixed(2) : null,
      ...(v.categorySlug ? { categorySlug: v.categorySlug } : {}),
      usageLimit: v.usageLimit,
      perUserLimit: v.perUserLimit,
      isWelcome: v.isWelcome ?? false,
      usageCount,
      startsAt: v.startsAt ? v.startsAt.toISOString() : null,
      endsAt: v.endsAt ? v.endsAt.toISOString() : null,
      createdAt: v.createdAt.toISOString(),
      updatedAt: v.updatedAt.toISOString(),
    };
  }

  private mapPromotionToResponse(p: {
    id: string;
    name: string;
    discountType: DiscountType;
    discountValue: Decimal;
    maxDiscountAmount: Decimal | null;
    minOrderAmount: Decimal | null;
    conditions: Prisma.JsonValue | null;
    status: PromotionStatus;
    startsAt: Date | null;
    endsAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }): PromotionResponse {
    return {
      id: p.id,
      name: p.name,
      discountType: p.discountType,
      discountValue: p.discountValue.toFixed(2),
      maxDiscountAmount: p.maxDiscountAmount ? p.maxDiscountAmount.toFixed(2) : null,
      minOrderAmount: p.minOrderAmount ? p.minOrderAmount.toFixed(2) : null,
      conditions: (p.conditions as Record<string, unknown>) ?? null,
      status: p.status,
      startsAt: p.startsAt ? p.startsAt.toISOString() : null,
      endsAt: p.endsAt ? p.endsAt.toISOString() : null,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    };
  }
}
