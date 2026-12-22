import { randomUUID } from 'node:crypto';

import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { Decimal } from 'decimal.js';

import {
  buildCsvDocument,
  formatVietnamDateTime,
  numberCell,
  textCell,
} from '../../common/csv/csv.util.js';
import { getTodayInVietnam } from '../../common/dates/calendar-date.util.js';
import { toPage } from '../../common/pagination/page.response.js';
import type { OrderStatus, Prisma } from '../../generated/prisma/client.js';
import type { CartOwner } from '../cart/index.js';
import type { AdminOrderFilter, AdminOrderQuery, OrderDetails } from '../orders/index.js';
import { CARRIER_ACTION_RULES } from '../shipping/index.js';
import {
  CheckoutService,
  isShipmentCreatingOrReconciling,
  REFUNDABLE,
  shipmentView,
} from './checkout.service.js';
import { refundSummary, reviewSurplus } from './refund-ledger.js';

const IN_DELIVERY: OrderStatus[] = ['PROCESSING', 'SHIPPED'];

const ORDER_STATUS_CSV_LABELS: Record<OrderStatus, string> = {
  PENDING_PAYMENT: 'Chờ thanh toán',
  PAYMENT_REVIEW: 'Chờ đối soát thanh toán',
  PENDING_CONFIRMATION: 'Chờ xác nhận COD',
  CONFIRMED: 'Đã xác nhận',
  PROCESSING: 'Đang xử lý',
  SHIPPED: 'Đang giao hàng',
  DELIVERED: 'Đã giao hàng',
  CANCELLED: 'Đã hủy',
  PARTIALLY_REFUNDED: 'Hoàn tiền một phần',
  REFUNDED: 'Đã hoàn tiền',
};

/**
 * Van hanh don cho ADMIN (ADR-038): danh sach/chi tiet moi khach, va cac buoc shop bam tay khi chua
 * noi hang van chuyen. Moi buoc chay duoi khoa don cua CheckoutService va bang buoc hop le cua
 * Orders; nut tren man quan tri doc `actions` de khong mo thao tac ma may chu se tu choi.
 */
@Injectable()
export class OrderAdminService {
  constructor(private readonly checkout: CheckoutService) {}

  async list(query: AdminOrderQuery) {
    const { items, total } = await this.checkout.orders.adminList(query);
    const rows = items.map((order) => ({
      ...summary(order),
      refundChannel: order.payments.flatMap((payment) => payment.refunds)[0]?.channel ?? null,
    }));
    return toPage(rows, total, query);
  }

  async detail(id: string) {
    return this.present(await this.checkout.orders.get(id));
  }

  async updateInternalNote(id: string, actorUserId: string, internalNote: string | null) {
    const updated = await this.checkout.orders.updateInternalNote(id, actorUserId, internalNote);
    return this.present(updated);
  }

  async exportCsv(query: AdminOrderFilter): Promise<{ csv: string; filename: string }> {
    const { orders, truncated } = await this.checkout.orders.adminExport(query);
    if (truncated) {
      throw new BadRequestException(
        'Số đơn khớp bộ lọc vượt quá 5.000 dòng. Vui lòng thu hẹp khoảng ngày hoặc trạng thái trước khi xuất CSV.',
      );
    }
    const headers = [
      'Mã đơn',
      'Ngày đặt (VN)',
      'Trạng thái',
      'Email khách',
      'Người nhận',
      'Số điện thoại',
      'Địa chỉ giao',
      'Số sản phẩm',
      'Tạm tính (VND)',
      'Giảm giá (VND)',
      'Phí vận chuyển (VND)',
      'Tổng thanh toán (VND)',
      'Ghi chú nội bộ',
    ];
    const rows = orders.map((order) => {
      const address = (order.shippingAddressSnapshot ?? {}) as Record<string, unknown>;
      const recipient = typeof address.recipientName === 'string' ? address.recipientName : '';
      const phone = typeof address.phone === 'string' ? address.phone : '';
      const fullAddress = [address.detailAddress, address.commune, address.province]
        .filter((part): part is string => typeof part === 'string' && part.trim() !== '')
        .join(', ');
      const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
      return [
        textCell(order.orderCode),
        textCell(formatVietnamDateTime(order.createdAt)),
        textCell(ORDER_STATUS_CSV_LABELS[order.status] ?? order.status),
        textCell(order.customerEmail),
        textCell(recipient),
        textCell(phone),
        textCell(fullAddress),
        numberCell(itemCount),
        numberCell(order.subtotalAmount.toFixed(2)),
        numberCell(order.discountAmount.toFixed(2)),
        numberCell(order.shippingFeeAmount.toFixed(2)),
        numberCell(order.totalAmount.toFixed(2)),
        textCell(order.internalNote ?? ''),
      ];
    });
    const suffix =
      query.from && query.to
        ? `${query.from}_${query.to}`
        : query.from
          ? `tu-${query.from}`
          : query.to
            ? `den-${query.to}`
            : getTodayInVietnam();
    return {
      csv: buildCsvDocument(headers, rows),
      filename: `don-hang-${suffix}.csv`,
    };
  }

  /** Shop da goi khach xac nhan don COD: chot kho (SALE), tru gio, giao hang; tien thu khi giao. */
  confirmCod(id: string, actor: string) {
    return this.step(id, async (order, tx, owner) => {
      if (order.status !== 'PENDING_CONFIRMATION' || codPayment(order)?.status !== 'PENDING')
        throw new ConflictException('Chỉ xác nhận đơn COD đang chờ xác nhận.');
      const items = this.checkout.stockItems(order);
      if (!(await this.checkout.inventory.commit(id, items, tx)))
        throw new ConflictException(
          'Hàng giữ cho đơn đã hết hạn hoặc không còn đủ tồn. Báo khách đặt lại.',
        );
      await this.checkout.orders.transition(id, 'PROCESSING', tx, actor);
      // Tru gio cua chu DA KHOA o withOrder. Doc lai chu tu `order` o day la sai thu tu khoa: don khach
      // vua duoc gan vao tai khoan (POST /orders/claim khong giu khoa don) se ra `userId`, va khoa
      // `cart:user:<id>` bi xin sau khi da giu `order:<id>` (docs/shared/lock-order.md, luat 1).
      await this.checkout.cart.consumePurchased(owner, items, tx);
    });
  }

  /** Don online da tra: shop bat dau dong goi. Tu day khach khong tu huy duoc nua. */
  startProcessing(id: string, actor: string) {
    return this.step(id, async (order, tx) => {
      if (order.status !== 'CONFIRMED')
        throw new ConflictException('Chỉ bắt đầu xử lý đơn đã thanh toán, chưa xử lý.');
      if (order.shipment)
        throw new ConflictException(
          'Đơn hàng đang có yêu cầu tạo hoặc đối soát vận đơn, vui lòng hoàn tất đối soát trước.',
        );
      if (hasPendingOrProcessedRefund(order))
        throw new ConflictException(
          'Đơn hàng đang có lệnh hoàn tiền chờ kết quả hoặc đã hoàn tiền, không thể bắt đầu xử lý.',
        );
      await this.checkout.orders.transition(id, 'PROCESSING', tx, actor);
    });
  }

  /**
   * Shop huy don online da tra truoc khi xu ly (khach goi bao huy, het hang...): tra kho va hoan
   * toan bo, cung duong voi khach tu huy. Don CONFIRMED khong hoan tay tung phan o man nay vi
   * hang van nam trong kho va don se ket, khong giao duoc (ADR-038).
   */
  async cancelRefund(id: string, actor: string, reason: string) {
    const order = await this.checkout.orders.get(id);
    // Don khach vang lai (ADR-236) cung huy-hoan duoc: chu la gio khach luc dat.
    await this.checkout.cancelAndRefund(id, await this.checkout.ownerOf(order), actor, reason);
    return this.detail(id);
  }

  /**
   * Shop huy don dang co van don GHN that chua lay hang (ADR-201): huy van don tren GHN truoc, GHN
   * tu choi thi 409 va khong doi gi. Sau do tra kho, tra luot voucher, huy don. COD chua thu thi
   * payment CANCELLED (khong tinh la bom hang); don tra truoc vao hang doi hoan tien, admin hoan o do.
   */
  async cancelWithCarrier(id: string, actor: string, reason: string) {
    const order = await this.checkout.orders.get(id);
    if (!hasRealCarrierShipment(order) || order.status !== 'PROCESSING')
      throw new ConflictException(
        'Chỉ huỷ theo vận đơn GHN cho đơn đang xử lý có vận đơn GHN thật.',
      );
    if (!isCancelledRealCarrierBeforePickup(order))
      await this.checkout.shipping.changeCarrierShipment(id, 'cancel', actor);
    return this.step(id, async (locked, tx) => {
      if (!isCancelledRealCarrierBeforePickup(locked))
        throw new ConflictException(
          'GHN chưa xác nhận huỷ vận đơn. Bấm "Đồng bộ từ GHN" rồi thử lại.',
        );
      await this.checkout.inventory.restock(id, this.checkout.stockItems(locked), tx);
      if (codPayment(locked)?.status === 'PENDING')
        await this.checkout.payments.expire(id, 'CANCELLED', tx);
      await this.checkout.promotions.releaseVoucherUsage(id, tx);
      await this.checkout.orders.transition(id, 'CANCELLED', tx, actor, {
        cancelSource: 'ADMIN',
        reason,
      });
    });
  }

  /** Da giao toi khach; voi COD day cung la luc ghi nhan tien mat da thu. */
  markDelivered(id: string, actor: string) {
    return this.step(id, async (order, tx) => {
      if (!IN_DELIVERY.includes(order.status))
        throw new ConflictException('Chỉ đánh dấu đã giao cho đơn đang giao.');
      if (hasRealCarrierShipment(order))
        throw new ConflictException(
          'Đơn hàng đang giao qua vận đơn GHN thật, chỉ chốt giao thành công qua đồng bộ GHN hoặc webhook.',
        );
      const cod = codPayment(order);
      if (cod?.status === 'PENDING')
        await this.checkout.payments.record(
          cod.id,
          'SUCCEEDED',
          `COD:${order.orderCode}:${randomUUID().slice(0, 8)}`,
          { collectedAt: new Date().toISOString(), actor },
          tx,
        );
      if (order.shipment && order.shipment.isMock !== false) {
        await tx.shipment.update({
          where: { orderId: id },
          data: {
            status: 'DELIVERED',
            statusNote: 'Shop đã xác nhận giao hàng thành công.',
          },
        });
      }
      await this.checkout.orders.transition(id, 'DELIVERED', tx, actor);
    });
  }

  /**
   * Khach khong nhan hang COD: hang ve kho, payment COD FAILED (dem so lan bom cho codBlock), don
   * CANCELLED. Don tra truoc giao that bai can hoan tien va doi tra, khong di qua day.
   */
  deliveryFailed(id: string, actor: string, reason: string) {
    return this.step(id, async (order, tx) => {
      const cod = codPayment(order);
      if (!IN_DELIVERY.includes(order.status) || cod?.status !== 'PENDING')
        throw new ConflictException('Chỉ ghi giao thất bại cho đơn COD đang giao, chưa thu tiền.');
      if (hasRealCarrierShipment(order) && !isCancelledRealCarrierBeforePickup(order))
        throw new ConflictException(
          'Đơn hàng đang giao qua vận đơn GHN thật, không thể tự chốt giao thất bại hoặc hoàn kho khi GHN chưa xác nhận.',
        );
      await this.checkout.inventory.restock(id, this.checkout.stockItems(order), tx);
      await this.checkout.payments.record(
        cod.id,
        'FAILED',
        `COD-FAILED:${order.orderCode}`,
        { reason, actor, at: new Date().toISOString() },
        tx,
      );
      await this.checkout.promotions.releaseVoucherUsage(id, tx);
      if (order.shipment && order.shipment.isMock !== false) {
        await tx.shipment.update({
          where: { orderId: id },
          data: {
            status: 'RETURNED',
            statusNote: reason,
          },
        });
      }
      await this.checkout.orders.transition(id, 'CANCELLED', tx, actor, {
        cancelSource: 'DELIVERY_FAILED',
        reason,
      });
    });
  }

  /** `owner` la chu ma withOrder da khoa gio (bac 2); buoc nao can dung gio thi dung dung chu nay. */
  private async step(
    id: string,
    work: (order: OrderDetails, tx: Prisma.TransactionClient, owner: CartOwner) => Promise<void>,
  ) {
    const initial = await this.checkout.orders.get(id);
    const owner = await this.checkout.ownerOf(initial);
    await this.checkout.withOrder(id, owner, (order, tx) => work(order, tx, owner));
    return this.detail(id);
  }

  /** Chi tiet cho ADMIN: view cua khach cong email, lich su, so hoan va thao tac hop le luc nay. */
  private present(order: OrderDetails) {
    const ledgers = order.payments.map((payment) => {
      const ledger = refundSummary(payment.transactions);
      const remaining = new Decimal(payment.amount).minus(ledger.refunded);
      // CONFIRMED khong nam trong REFUNDABLE: dung cancelRefund (tra kho + hoan toan bo).
      // Don tra truoc luon hoan duoc: qua cong neu cong bat hoan tu dong, khong thi hoan tay (ADR-111).
      const refundable =
        payment.status === 'SUCCEEDED' &&
        !!payment.gateway &&
        payment.gateway !== 'COD' &&
        !isShipmentCreatingOrReconciling(order.shipment) &&
        REFUNDABLE.includes(order.status) &&
        remaining.gt(0) &&
        !ledger.pending;
      return {
        paymentId: payment.id,
        gateway: payment.gateway,
        status: payment.status,
        amount: new Decimal(payment.amount).toFixed(2),
        refundedAmount: ledger.refunded.toFixed(2),
        refundableAmount: refundable ? remaining.toFixed(2) : null,
        refundMode: refundable
          ? this.checkout.autoRefund(payment.gateway)
            ? ('GATEWAY' as const)
            : ('MANUAL' as const)
          : null,
        refunds: ledger.refunds,
        pendingRefund: ledger.pending,
      };
    });
    const cod = codPayment(order);
    const realCarrier = hasRealCarrierShipment(order);
    const cancelledBeforePickup = isCancelledRealCarrierBeforePickup(order);
    const review = reviewSurplus(order);
    const baseView = this.checkout.view(order);
    return {
      ...baseView,
      ...(Array.isArray(baseView.items)
        ? {
            items: baseView.items.map((item, idx) => ({
              ...item,
              sku: order.items?.[idx]?.productVariant?.sku ?? null,
            })),
          }
        : {}),
      // Cuoc thuc te tu hang van chuyen luc dat don (chi admin thay de doi chieu, ke ca khi khach duoc freeship).
      carrierShippingFee: order.carrierShippingFee ? order.carrierShippingFee.toFixed(2) : null,
      // Admin can ma GHN va ghi chu goc de doi soat; ban cho khach da loc o view() (ADR-122).
      shipment: shipmentView(order.shipment, 'admin'),
      userId: order.userId,
      customerEmail: order.customerEmail,
      internalNote: order.internalNote ?? null,
      history: order.statusHistory.map((row) => ({
        status: row.status,
        at: row.createdAt.toISOString(),
        actorUserId: row.actorUserId,
      })),
      ledgers,
      surplusAmount: review?.surplus.gt(0) ? review.surplus.toFixed(2) : null,
      actions: {
        confirmCod: order.status === 'PENDING_CONFIRMATION' && cod?.status === 'PENDING',
        startProcessing:
          order.status === 'CONFIRMED' && !order.shipment && !hasPendingOrProcessedRefund(order),
        cancelRefund: !!this.checkout.selfRefundablePayment(order),
        markDelivered: IN_DELIVERY.includes(order.status) && !realCarrier,
        deliveryFailed:
          IN_DELIVERY.includes(order.status) &&
          cod?.status === 'PENDING' &&
          (!realCarrier || cancelledBeforePickup),
        cancelWithCarrier:
          realCarrier &&
          order.status === 'PROCESSING' &&
          (cancelledBeforePickup ||
            (order.shipment?.status === 'PENDING' &&
              CARRIER_ACTION_RULES.cancel.carrierStatuses.includes(
                order.shipment.carrierStatus ?? '',
              ))),
      },
    };
  }
}

function hasPendingOrProcessedRefund(order: OrderDetails) {
  const ledgers = order.payments.map((p) => refundSummary(p.transactions));
  if (ledgers.some((l) => l.pending)) return true;
  if (!ledgers.some((l) => l.refunded.gt(0))) return false;
  const net = order.payments.reduce(
    (sum, p, i) =>
      p.status === 'SUCCEEDED' ? sum.plus(p.amount).minus(ledgers[i]!.refunded) : sum,
    new Decimal(0),
  );
  return (
    !net.eq(order.totalAmount) ||
    !order.statusHistory.some((row) => row.status === 'PAYMENT_REVIEW')
  );
}

const codPayment = (order: OrderDetails) =>
  order.payments.find((payment) => payment.gateway === 'COD');

const hasRealCarrierShipment = (order: OrderDetails) =>
  Boolean(order.shipment && order.shipment.isMock === false);

/**
 * GHN chỉ cho hủy vận đơn (`cancel`) trước khi shipper lấy hàng (`order.status === 'PROCESSING'`).
 * Khi đó `cancel` là trạng thái cuối bên GHN và hàng vẫn còn trong kho, nên admin được phép
 * chốt hủy đơn COD & hoàn kho (hoặc tạo vận đơn thay thế) sau khi xác nhận hàng tại kho.
 */
const isCancelledRealCarrierBeforePickup = (order: OrderDetails) =>
  Boolean(
    order.shipment &&
    order.shipment.isMock === false &&
    order.shipment.status === 'FAILED' &&
    order.shipment.carrierStatus === 'cancel' &&
    order.status === 'PROCESSING',
  );

function summary(order: OrderDetails) {
  const latest = order.payments[0];
  const ledgers = order.payments.map((payment) => refundSummary(payment.transactions));
  return {
    id: order.id,
    orderCode: order.orderCode,
    status: order.status,
    createdAt: order.createdAt.toISOString(),
    customerEmail: order.customerEmail,
    totalAmount: order.totalAmount.toFixed(2),
    itemCount: order.items.reduce((sum, item) => sum + item.quantity, 0),
    gateway: latest?.gateway ?? null,
    paymentStatus: latest?.status ?? null,
    reviewAmount: (
      reviewSurplus(order)?.surplus ??
      order.payments.reduce(
        (sum, payment, i) =>
          payment.status === 'SUCCEEDED'
            ? sum.plus(payment.amount).minus(ledgers[i]!.refunded)
            : sum,
        new Decimal(0),
      )
    ).toFixed(2),
    refundedAmount: ledgers
      .reduce((sum, ledger) => sum.plus(ledger.refunded), new Decimal(0))
      .toFixed(2),
    refundPending: ledgers.some((ledger) => !!ledger.pending),
  };
}
