import { Module } from '@nestjs/common';

import { PrismaModule } from '../../infra/prisma/prisma.module.js';
import { AuthModule } from '../auth/index.js';
import { AdminAuditLogsController } from './admin-audit-logs.controller.js';
import { AdminAuditLogsService } from './admin-audit-logs.service.js';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [AdminAuditLogsController],
  providers: [AdminAuditLogsService],
  exports: [AdminAuditLogsService],
})
export class AuditModule {}
