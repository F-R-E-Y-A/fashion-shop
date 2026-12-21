import { PrismaClient } from '../../src/generated/prisma/client.js';
import { DiscountType, PromotionStatus, VoucherStatus } from '../../src/generated/prisma/enums.js';

export const SAMPLE_VOUCHERS = [
  {
    id: '00000000-0000-4000-8000-000000000101',
    code: 'FREYA10',
    status: VoucherStatus.ACTIVE,
    discountType: DiscountType.PERCENTAGE,
    discountValue: '10',
    maxDiscountAmount: '50000',
    minOrderAmount: '200000',
    usageLimit: 100,
    perUserLimit: 2,
  },
  {
    id: '00000000-0000-4000-8000-000000000102',
    code: 'GIAM50K',
    status: VoucherStatus.ACTIVE,
    discountType: DiscountType.FIXED_AMOUNT,
    discountValue: '50000',
    maxDiscountAmount: null,
    minOrderAmount: '300000',
    usageLimit: 50,
    perUserLimit: 1,
  },
  {
    id: '00000000-0000-4000-8000-000000000103',
    code: 'CHAOBANMOI',
    status: VoucherStatus.ACTIVE,
    discountType: DiscountType.FIXED_AMOUNT,
    discountValue: '30000',
    maxDiscountAmount: null,
    minOrderAmount: '150000',
    usageLimit: 500,
    perUserLimit: 1,
  },
  {
    id: '00000000-0000-4000-8000-000000000104',
    code: 'FREYAVIP',
    status: VoucherStatus.ACTIVE,
    discountType: DiscountType.PERCENTAGE,
    discountValue: '20',
    maxDiscountAmount: '100000',
    minOrderAmount: '400000',
    usageLimit: 20,
    perUserLimit: 1,
  },
  // ADR-238 quyen loi 5 (D3, gia dinh moc Shopee 50K, admin doi duoc): ma chao mung gui qua email sau
  // khi xac minh; don dau dat bang tai khoan, moi tai khoan va moi SDT nhan hang mot lan.
  {
    id: '00000000-0000-4000-8000-000000000105',
    code: 'CHAOMUNG50',
    status: VoucherStatus.ACTIVE,
    discountType: DiscountType.FIXED_AMOUNT,
    discountValue: '50000',
    minOrderAmount: '300000',
    perUserLimit: 1,
    isWelcome: true,
  },
];

export const SAMPLE_PROMOTIONS = [
  {
    id: '00000000-0000-4000-8000-000000000201',
    name: 'Khuyến mãi Khai trương mùa thu Freya 2026',
    discountType: DiscountType.PERCENTAGE,
    discountValue: '15',
    maxDiscountAmount: '100000',
    minOrderAmount: '300000',
    status: PromotionStatus.ACTIVE,
  },
];

export async function seedPromotions(
  prisma: PrismaClient,
): Promise<{ vouchers: number; promotions: number }> {
  // BUG-082: dung createMany + skipDuplicates thay vi upsert theo code voi UUID co dinh
  // de khong ghi de cau hinh admin da sua/tat va khong dung PK khi admin doi ma FREYA10 luc boot.
  await prisma.voucher.createMany({ data: SAMPLE_VOUCHERS, skipDuplicates: true });
  await prisma.promotion.createMany({ data: SAMPLE_PROMOTIONS, skipDuplicates: true });

  return { vouchers: SAMPLE_VOUCHERS.length, promotions: SAMPLE_PROMOTIONS.length };
}
