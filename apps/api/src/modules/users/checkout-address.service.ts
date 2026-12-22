import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';

import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { deliverableCommuneWhere } from './administrative-areas.service.js';

/** Dia chi khach nhap ngay o trang thanh toan (khach vang lai, ADR-236); da qua luat cua DTO. */
export interface InlineAddressInput {
  recipientName: string;
  phone: string;
  administrativeAreaId: string;
  detailAddress: string;
  postalCode?: string | null;
}

@Injectable()
export class CheckoutAddressService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Email da xac minh cua tai khoan, hoac null (chua xac minh, tai khoan Zalo khong co email that). Checkout
   * chi gan don khach vang lai vao tai khoan khi email nay khop email dat don (ADR-236 diem 4).
   */
  async verifiedEmail(userId: string): Promise<string | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, emailVerifiedAt: true },
    });
    return user?.emailVerifiedAt ? user.email : null;
  }

  /**
   * Ban chup dia chi cho don khach vang lai, cung dang voi `get` nhung khong co `id` vi khong luu vao
   * so dia chi. Xa phai dang giao duoc nhu dia chi trong so; khong thi 422 cung ma voi so dia chi.
   * Khong ghi gi.
   */
  async fromInput(input: InlineAddressInput, tx?: Prisma.TransactionClient) {
    const area = await (tx ?? this.prisma).administrativeArea.findFirst({
      where: { id: input.administrativeAreaId, ...deliverableCommuneWhere },
      include: { parent: true },
    });
    if (!area)
      throw new UnprocessableEntityException({
        error: 'INVALID_ADMINISTRATIVE_AREA',
        message: 'Xã/phường này chưa hỗ trợ giao hàng. Chọn lại xã/phường.',
      });
    return {
      recipientName: input.recipientName,
      phone: input.phone,
      administrativeAreaId: area.id,
      commune: area.name,
      province: area.parent!.name,
      detailAddress: input.detailAddress,
      postalCode: input.postalCode ?? null,
    };
  }

  async get(userId: string, id: string, tx?: Prisma.TransactionClient) {
    const row = await (tx ?? this.prisma).address.findFirst({
      where: { id, userId, administrativeArea: deliverableCommuneWhere },
      include: { administrativeArea: { include: { parent: true } } },
    });
    if (!row) throw new NotFoundException('Địa chỉ không tồn tại hoặc không còn hỗ trợ giao hàng.');
    return {
      id: row.id,
      recipientName: row.recipientName,
      phone: row.phone,
      administrativeAreaId: row.administrativeAreaId,
      commune: row.administrativeArea.name,
      province: row.administrativeArea.parent!.name,
      detailAddress: row.detailAddress,
      postalCode: row.postalCode,
    };
  }
}
