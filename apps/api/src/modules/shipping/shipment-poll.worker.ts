import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { Env } from '../../infra/config/env.js';
import { CodReconciliationService } from './cod-reconciliation.service.js';
import { GhnCarrierGateway } from './ghn.carrier.js';
import { ShippingService } from './shipping.service.js';

/**
 * Viec 81 (ADR-200): webhook GHN co the lo hoac den tre, nen dinh ky hoi GHN trang thai cac van don
 * that chua ket thuc. Moi van don di qua syncShipmentFromCarrier (khoa don + so updatedAt), nen hai
 * instance cung poll khong ghi de nhau. GHN_POLL_INTERVAL_MS=0 hoac chua cau hinh GHN thi tat.
 */
@Injectable()
export class ShipmentPollWorker implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(ShipmentPollWorker.name);
  private timer: NodeJS.Timeout | null = null;
  private isRunning = false;

  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly ghn: GhnCarrierGateway,
    private readonly shipping: ShippingService,
    @Optional() private readonly codReconciliation?: CodReconciliationService,
  ) {}

  onApplicationBootstrap(): void {
    const intervalMs = this.config.get('GHN_POLL_INTERVAL_MS', { infer: true });
    if (!intervalMs || !this.ghn.configured()) {
      this.logger.log('Poll GHN dang tat (GHN_POLL_INTERVAL_MS=0 hoac chua cau hinh GHN).');
      return;
    }
    this.logger.log(`Poll GHN da bat, chu ky ${intervalMs}ms.`);
    this.timer = setInterval(() => {
      void this.runOnce();
    }, intervalMs);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async runOnce(): Promise<{ executed: boolean }> {
    if (this.isRunning) return { executed: false };
    this.isRunning = true;
    try {
      const result = await this.shipping.pollActiveShipments();
      if (result.checked > 0) {
        this.logger.log(
          `Poll GHN: hoi ${result.checked}, doi ${result.changed}, loi ${result.failed}.`,
        );
      }
      // Viec 146: doi soat tien thu ho cac van don da giao, sau khi trang thai vua dong bo.
      const cod = await this.codReconciliation?.reconcilePending();
      if (cod && cod.checked > 0) {
        this.logger.log(
          `Doi soat COD: hoi ${cod.checked}, lech ${cod.mismatched}, loi ${cod.failed}.`,
        );
      }
      return { executed: true };
    } catch (err) {
      this.logger.error(`Poll GHN that bai: ${err instanceof Error ? err.message : String(err)}`);
      return { executed: true };
    } finally {
      this.isRunning = false;
    }
  }
}
