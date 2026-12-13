import { Injectable, type OnModuleInit } from '@nestjs/common';

import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { type HomepageOccasionSource, ShopSettingsService } from '../settings/index.js';
import { activeOccasions } from './product-occasions.js';

export interface OccasionSummary {
  code: string;
  name: string;
}

/**
 * Doc bang occasions (ADR-216) cho trang chu, bo phoi va settings. Luc khoi dong dang ky lam nguon
 * ma dip cho ShopSettingsService (ADR-218): settings kiem `occasionTiles` ma khong import products.
 */
@Injectable()
export class OccasionsService implements OnModuleInit, HomepageOccasionSource {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: ShopSettingsService,
  ) {}

  onModuleInit(): void {
    this.settings.registerOccasionSource(this);
  }

  /** Dip dang bat theo thu tu hien thi. */
  async listActive(): Promise<OccasionSummary[]> {
    const rows = await activeOccasions(this.prisma);
    return rows.map(({ code, name }) => ({ code, name }));
  }

  async activeOccasionCodes(): Promise<string[]> {
    return (await this.listActive()).map(({ code }) => code);
  }
}
