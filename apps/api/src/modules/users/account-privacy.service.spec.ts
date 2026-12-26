import {
  BadRequestException,
  ConflictException,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import { UserStatus } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { PasswordHasherService } from '../auth/index.js';
import type { OrdersService } from '../orders/index.js';
import { AccountPrivacyService } from './account-privacy.service.js';

function createMocks() {
  const tx = {
    $executeRaw: vi.fn().mockResolvedValue(1),
    user: {
      findUnique: vi.fn(),
      update: vi.fn().mockResolvedValue({}),
    },
    return: {
      count: vi.fn().mockResolvedValue(0),
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    refund: {
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    review: {
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    searchQueryLog: {
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    address: { deleteMany: vi.fn().mockResolvedValue({ count: 1 }) },
    cart: { deleteMany: vi.fn().mockResolvedValue({ count: 1 }) },
    wishlist: { deleteMany: vi.fn().mockResolvedValue({ count: 0 }) },
    recentlyViewed: { deleteMany: vi.fn().mockResolvedValue({ count: 0 }) },
    userBodyProfile: { deleteMany: vi.fn().mockResolvedValue({ count: 0 }) },
    notification: { deleteMany: vi.fn().mockResolvedValue({ count: 2 }) },
    notificationPreference: { deleteMany: vi.fn().mockResolvedValue({ count: 1 }) },
    otpCode: { deleteMany: vi.fn().mockResolvedValue({ count: 0 }) },
    passwordResetGrant: { deleteMany: vi.fn().mockResolvedValue({ count: 0 }) },
    userOAuthAccount: { deleteMany: vi.fn().mockResolvedValue({ count: 0 }) },
    userRecoveryCode: { deleteMany: vi.fn().mockResolvedValue({ count: 0 }) },
    userRole: { deleteMany: vi.fn().mockResolvedValue({ count: 1 }) },
    refreshToken: { updateMany: vi.fn().mockResolvedValue({ count: 2 }) },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
  };

  const prisma = {
    user: { findUnique: vi.fn() },
    address: { findMany: vi.fn().mockResolvedValue([]) },
    review: { findMany: vi.fn().mockResolvedValue([]) },
    return: { findMany: vi.fn().mockResolvedValue([]) },
    notificationPreference: { findMany: vi.fn().mockResolvedValue([]) },
    userBodyProfile: { findUnique: vi.fn().mockResolvedValue(null) },
    $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
  };

  const orders = {
    exportUserOrders: vi.fn().mockResolvedValue([]),
    countActiveOrdersForUser: vi.fn().mockResolvedValue(0),
    countOrdersOwingRefundForUser: vi.fn().mockResolvedValue(0),
    anonymizeUserOrders: vi.fn().mockResolvedValue(2),
  };

  const passwordHasher = {
    verify: vi.fn().mockResolvedValue(true),
    hash: vi.fn().mockResolvedValue('$2b$12$scrambledhashvalue'),
  };

  const service = new AccountPrivacyService(
    prisma as unknown as PrismaService,
    orders as unknown as OrdersService,
    passwordHasher as unknown as PasswordHasherService,
  );

  return { service, prisma, tx, orders, passwordHasher };
}

const USER_ID = '11111111-1111-4111-8111-111111111111';

describe('AccountPrivacyService (HT-06 viec 90)', () => {
  it('xuat du lieu ca nhan dang JSON gom ho so, dia chi, don hang va khong lo passwordHash', async () => {
    const { service, prisma, orders } = createMocks();
    const now = new Date('2026-12-04T03:00:00.000Z');
    prisma.user.findUnique.mockResolvedValue({
      id: USER_ID,
      email: 'khach@example.test',
      fullName: 'Nguyễn Minh',
      phone: '0901234567',
      status: UserStatus.ACTIVE,
      emailVerifiedAt: now,
      createdAt: now,
      updatedAt: now,
    });
    prisma.address.findMany.mockResolvedValue([
      {
        id: 'addr-1',
        recipientName: 'Nguyễn Minh',
        phone: '0901234567',
        detailAddress: '12 Lê Lợi',
        postalCode: null,
        isDefault: true,
        createdAt: now,
        administrativeArea: { name: 'Phường Bến Nghé', parent: { name: 'TP. Hồ Chí Minh' } },
      },
    ]);
    orders.exportUserOrders.mockResolvedValue([
      {
        orderCode: 'FR2612040001',
        status: 'DELIVERED',
        subtotalAmount: '300000.00',
        discountAmount: '0.00',
        shippingFeeAmount: '30000.00',
        totalAmount: '330000.00',
        shippingAddress: { recipientName: 'Nguyễn Minh' },
        createdAt: now.toISOString(),
        items: [],
      },
    ]);
    prisma.return.findMany.mockResolvedValue([
      {
        id: 'ret-1',
        status: 'COMPLETED',
        reasonCode: 'CHANGED_MIND',
        reason: 'Khong vua',
        refundAccountNumber: 'encrypted-secret-blob',
        createdAt: now,
      },
    ]);

    const result = await service.exportMyData(USER_ID);

    expect(result.schemaVersion).toBe(1);
    expect(result.profile.email).toBe('khach@example.test');
    expect('passwordHash' in result.profile).toBe(false);
    expect(result.addresses).toHaveLength(1);
    expect(result.orders).toHaveLength(1);
    expect(result.returns[0]).toEqual({
      id: 'ret-1',
      status: 'COMPLETED',
      reasonCode: 'CHANGED_MIND',
      reason: 'Khong vua',
      hasRefundBankAccount: true,
      createdAt: now.toISOString(),
    });
  });

  it('tu choi xuat du lieu neu tai khoan khong con ACTIVE', async () => {
    const { service, prisma } = createMocks();
    prisma.user.findUnique.mockResolvedValue({ id: USER_ID, status: UserStatus.DISABLED });
    await expect(service.exportMyData(USER_ID)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('chan ADMIN tu xoa tai khoan (422 CANNOT_DELETE_ADMIN)', async () => {
    const { service, prisma } = createMocks();
    prisma.user.findUnique.mockResolvedValue({
      id: USER_ID,
      status: UserStatus.ACTIVE,
      passwordHash: 'hash',
      userRoles: [{ role: { code: 'ADMIN' } }],
    });

    await expect(service.deleteMyAccount(USER_ID, 'Pass1234')).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('sai mat khau hien tai tra 400 CURRENT_PASSWORD_INVALID va khong mo transaction', async () => {
    const { service, prisma, passwordHasher } = createMocks();
    prisma.user.findUnique.mockResolvedValue({
      id: USER_ID,
      status: UserStatus.ACTIVE,
      passwordHash: 'hash',
      userRoles: [{ role: { code: 'CUSTOMER' } }],
    });
    passwordHasher.verify.mockResolvedValue(false);

    await expect(service.deleteMyAccount(USER_ID, 'Wrong123')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('chan xoa tai khoan khi con don hang dang xu ly (409 ACTIVE_ORDERS_EXIST)', async () => {
    const { service, prisma, tx, orders } = createMocks();
    const activeUser = {
      id: USER_ID,
      email: 'khach@example.test',
      status: UserStatus.ACTIVE,
      passwordHash: 'hash',
      userRoles: [{ role: { code: 'CUSTOMER' } }],
    };
    prisma.user.findUnique.mockResolvedValue(activeUser);
    tx.user.findUnique.mockResolvedValue(activeUser);
    orders.countActiveOrdersForUser.mockResolvedValue(1);

    await expect(service.deleteMyAccount(USER_ID, 'Pass1234')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(orders.anonymizeUserOrders).not.toHaveBeenCalled();
    expect(tx.user.update).not.toHaveBeenCalled();
  });

  it('review #217 chan xoa khi shop con no tien hoan (409 REFUND_OUTSTANDING), khong an danh don', async () => {
    const { service, prisma, tx, orders } = createMocks();
    const activeUser = {
      id: USER_ID,
      email: 'khach@example.test',
      status: UserStatus.ACTIVE,
      passwordHash: 'hash',
      userRoles: [{ role: { code: 'CUSTOMER' } }],
    };
    prisma.user.findUnique.mockResolvedValue(activeUser);
    tx.user.findUnique.mockResolvedValue(activeUser);
    orders.countOrdersOwingRefundForUser.mockResolvedValue(1);

    await expect(service.deleteMyAccount(USER_ID, 'Pass1234')).rejects.toMatchObject({
      response: { error: 'REFUND_OUTSTANDING' },
    });
    expect(orders.anonymizeUserOrders).not.toHaveBeenCalled();
    expect(tx.user.update).not.toHaveBeenCalled();
  });

  it('xoa tai khoan thanh cong: an danh hoa don hang, thu hoi token, xoa PII va vo hieu hoa user', async () => {
    const { service, prisma, tx, orders } = createMocks();
    const activeUser = {
      id: USER_ID,
      email: 'khach@example.test',
      status: UserStatus.ACTIVE,
      passwordHash: 'hash',
      userRoles: [{ role: { code: 'CUSTOMER' } }],
    };
    prisma.user.findUnique.mockResolvedValue(activeUser);
    tx.user.findUnique.mockResolvedValue(activeUser);
    orders.anonymizeUserOrders.mockResolvedValue(2);

    const res = await service.deleteMyAccount(USER_ID, 'Pass1234');

    expect(res).toEqual({ deleted: true, anonymizedOrdersCount: 2 });
    expect(tx.refund.updateMany).toHaveBeenCalledWith({
      where: {
        OR: [{ returnRequest: { userId: USER_ID } }, { payment: { order: { userId: USER_ID } } }],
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
    expect(orders.anonymizeUserOrders).toHaveBeenCalledWith(USER_ID, tx);
    expect(tx.address.deleteMany).toHaveBeenCalledWith({ where: { userId: USER_ID } });
    expect(tx.cart.deleteMany).toHaveBeenCalledWith({ where: { userId: USER_ID } });
    expect(tx.userOAuthAccount.deleteMany).toHaveBeenCalledWith({ where: { userId: USER_ID } });
    expect(tx.userRecoveryCode.deleteMany).toHaveBeenCalledWith({ where: { userId: USER_ID } });
    expect(tx.refreshToken.updateMany).toHaveBeenCalled();
    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: USER_ID },
      data: expect.objectContaining({
        status: UserStatus.DISABLED,
        email: `deleted-${USER_ID}@anonymized.local`,
        fullName: null,
        phone: null,
        avatarUrl: null,
        totpEnabled: false,
        totpSecretEncrypted: null,
        totpEnabledAt: null,
        authVersion: { increment: 1 },
      }),
    });
    expect(tx.auditLog.create).toHaveBeenCalled();
  });

  it('exportMyData phan anh dung hasRefundBankAccount tu bang refunds ma hoa (ADR-168)', async () => {
    const { service, prisma } = createMocks();
    const now = new Date('2026-12-04T03:00:00.000Z');
    prisma.user.findUnique.mockResolvedValue({
      id: USER_ID,
      email: 'khach@example.test',
      fullName: 'Nguyễn Minh',
      phone: '0901234567',
      status: UserStatus.ACTIVE,
      emailVerifiedAt: now,
      createdAt: now,
      updatedAt: now,
    });
    prisma.return.findMany.mockResolvedValue([
      {
        id: 'ret-encrypted',
        status: 'COMPLETED',
        reasonCode: 'DEFECTIVE',
        reason: 'Lỗi đường may',
        refundAccountNumber: null,
        refunds: [{ accountCipher: 'cipher-blob', accountLast4: '6789' }],
        createdAt: now,
      },
    ]);

    const result = await service.exportMyData(USER_ID);
    expect(result.returns[0]?.hasRefundBankAccount).toBe(true);
  });
});
