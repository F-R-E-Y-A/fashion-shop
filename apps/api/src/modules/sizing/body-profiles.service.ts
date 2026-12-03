import { Injectable } from '@nestjs/common';

import { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { BodyProfileResponse, SaveBodyProfileDto } from './sizing.dto.js';

const profileSelect = {
  heightCm: true,
  weightKg: true,
  chestCm: true,
  waistCm: true,
  hipCm: true,
  fitPreference: true,
  consentAt: true,
} as const;

@Injectable()
export class BodyProfilesService {
  constructor(private readonly prisma: PrismaService) {}

  find(userId: string): Promise<BodyProfileResponse | null> {
    return this.prisma.userBodyProfile.findUnique({ where: { userId }, select: profileSelect });
  }

  save(userId: string, input: SaveBodyProfileDto): Promise<BodyProfileResponse> {
    const data = {
      heightCm: input.heightCm,
      weightKg: input.weightKg,
      chestCm: input.chestCm ?? null,
      waistCm: input.waistCm ?? null,
      hipCm: input.hipCm ?? null,
      fitPreference: input.fitPreference ?? 'REGULAR',
    } as const;
    return this.prisma.userBodyProfile.upsert({
      where: { userId },
      create: { userId, ...data, consentAt: new Date() },
      update: data,
      select: profileSelect,
    });
  }

  async remove(userId: string): Promise<void> {
    await this.prisma.userBodyProfile.deleteMany({ where: { userId } });
  }
}
