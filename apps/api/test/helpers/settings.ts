import type { PrismaClient } from '../../src/generated/prisma/client.js';

/**
 * ADR-238 quyen loi 1 ha nguong freeship cho don dat bang tai khoan (mac dinh 350.000d). Bai kiem
 * nghiep vu khac (voucher, phi GHN, hoan tien) tinh so theo mot nguong chung 500.000d: goi ham nay
 * sau `resetDatabase` de don thanh vien dung dung nguong chung nhu truoc. Nguong thanh vien luu o muc
 * tran nen gia tri hieu luc luon bang nguong chung, ke ca khi bai doi nguong chung (ADR-244).
 * Quyen loi 1 kiem rieng o `member-benefits.http.spec.ts`.
 */
export async function membersUseGuestFreeShipThreshold(prisma: PrismaClient): Promise<void> {
  await prisma.shopSetting.upsert({
    where: { id: 'default' },
    create: { id: 'default', memberFreeShipThreshold: '100000000' },
    update: { memberFreeShipThreshold: '100000000' },
  });
}
