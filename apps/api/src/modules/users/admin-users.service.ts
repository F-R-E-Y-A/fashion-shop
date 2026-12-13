import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { skipOf, toPage } from '../../common/pagination/page.response.js';
import { type Prisma, UserStatus } from '../../generated/prisma/client.js';
import { isUniqueViolation } from '../../infra/prisma/db-errors.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { RoleCode } from '../auth/index.js';
import { AdminAuditAction, AUDIT_ENTITY_USER } from './admin-audit.js';
import type { AdminUserListResponse, AdminUserResponse } from './dto/admin-user.response.js';
import type { AdminUserSort, ListAdminUsersQuery } from './dto/list-admin-users.query.js';

/** Allowlist cot duoc doc: them truong vao response thi phai them o day, co chu y. */
const adminUserSelect = {
  id: true,
  email: true,
  status: true,
  emailVerifiedAt: true,
  createdAt: true,
  userRoles: { select: { role: { select: { code: true } } } },
} satisfies Prisma.UserSelect;

type AdminUserRow = Prisma.UserGetPayload<{ select: typeof adminUserSelect }>;

/**
 * Sort cua API la allowlist anh xa sang orderBy co kieu; khong bao gio dua chuoi tu query vao Prisma.
 * id tang dan la tieu chi phu: hai tai khoan trung createdAt van co thu tu on dinh giua cac trang.
 */
const ADMIN_USER_ORDER: Record<AdminUserSort, Prisma.UserOrderByWithRelationInput[]> = {
  newest: [{ createdAt: 'desc' }, { id: 'asc' }],
  oldest: [{ createdAt: 'asc' }, { id: 'asc' }],
  email_asc: [{ email: 'asc' }, { id: 'asc' }],
  email_desc: [{ email: 'desc' }, { id: 'asc' }],
};

/**
 * Prisma bien `contains` thanh ILIKE '%gia tri%' va KHONG escape ky tu dac biet cua LIKE (do bang
 * test/admin-users-filters.http.spec.ts: chua escape thi q=% khop moi tai khoan). Gia tri van la tham
 * so cua cau lenh nen khong co SQL injection; chi can bien \, % va _ thanh ky tu thuong. Postgres dung
 * \ lam ky tu escape mac dinh cua LIKE/ILIKE.
 */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/** Dieu kien loc, ket hop AND; count va findMany dung chung de total khop bo loc. */
function adminUserWhere(query: ListAdminUsersQuery): Prisma.UserWhereInput {
  return {
    ...(query.q ? { email: { contains: escapeLikePattern(query.q), mode: 'insensitive' } } : {}),
    ...(query.status ? { status: UserStatus[query.status] } : {}),
    ...(query.role ? { userRoles: { some: { role: { code: query.role } } } } : {}),
    ...(query.verified === undefined
      ? {}
      : { emailVerifiedAt: query.verified ? { not: null } : null }),
  };
}

type StatusChangeOutcome =
  | { status: 'CHANGED'; user: AdminUserRow }
  | { status: 'NOT_FOUND' }
  | { status: 'WRONG_STATE' }
  | { status: 'CANNOT_LOCK_SELF' }
  | { status: 'CANNOT_LOCK_ADMIN' };

const normalizeUuid = (id: string): string => id.trim().toLowerCase();

/**
 * Doc va khoa/mo khoa tai khoan cho quan tri vien. Quyen do RequireRoles o controller ep; id nguoi
 * thao tac (actorId) lay tu CurrentUser, khong bao gio tu than request.
 */
@Injectable()
export class AdminUsersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: ListAdminUsersQuery): Promise<AdminUserListResponse> {
    // Dem va lay trong cung mot giao dich, CUNG mot where, de total la tong theo bo loc chu khong
    // tinh tu items; id pha hoa de phan trang on dinh, khong lap hay sot dong giua hai trang.
    const where = adminUserWhere(query);
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        select: adminUserSelect,
        orderBy: ADMIN_USER_ORDER[query.sort ?? 'newest'],
        skip: skipOf(query),
        take: query.pageSize,
      }),
    ]);

    return toPage(
      rows.map((row) => this.toResponse(row)),
      total,
      query,
    );
  }

  async findById(id: string): Promise<AdminUserResponse> {
    const normalizedId = normalizeUuid(id);
    const row = await this.prisma.user.findUnique({
      where: { id: normalizedId },
      select: adminUserSelect,
    });
    if (!row) throw new NotFoundException('Khong tim thay nguoi dung');
    return this.toResponse(row);
  }

  /**
   * ACTIVE -> LOCKED. Trong CUNG mot giao dich: doi trang thai, tang authVersion (moi access token cu
   * bi AuthGuard tu choi ngay, va KHONG song lai sau khi mo khoa vi mo khoa khong giam authVersion),
   * thu hoi moi refresh token con hieu luc (token bi thu hoi khong co replacedByTokenId nen refresh
   * luon tra 401, ke ca sau khi mo khoa), va ghi nhat ky. Khong tu khoa minh va khong khoa tai khoan
   * ADMIN khac: luon bao toan it nhat mot quan tri vien dang hoat dong ke ca khi hai admin khoa cheo.
   */
  async lock(actorId: string, targetId: string): Promise<AdminUserResponse> {
    const normalizedActorId = normalizeUuid(actorId);
    const normalizedTargetId = normalizeUuid(targetId);

    if (normalizedActorId === normalizedTargetId) {
      throw new UnprocessableEntityException({
        error: 'CANNOT_LOCK_SELF',
        message: 'Khong the tu khoa tai khoan cua chinh minh',
      });
    }

    const outcome = await this.changeStatus({
      targetId: normalizedTargetId,
      from: UserStatus.ACTIVE,
      to: UserStatus.LOCKED,
      bumpAuthVersion: true,
      revokeSessions: true,
      forbidAdmin: true,
      action: AdminAuditAction.LOCK_USER,
      actorId: normalizedActorId,
    });
    return this.mapOutcome(outcome, 'USER_NOT_ACTIVE', 'Chi khoa duoc tai khoan dang hoat dong');
  }

  /**
   * LOCKED -> ACTIVE. Khong phat hanh token, khong giam authVersion, khong phuc hoi refresh token:
   * nguoi dung phai dang nhap lai tu dau.
   */
  async unlock(actorId: string, targetId: string): Promise<AdminUserResponse> {
    const outcome = await this.changeStatus({
      targetId: normalizeUuid(targetId),
      from: UserStatus.LOCKED,
      to: UserStatus.ACTIVE,
      bumpAuthVersion: false,
      revokeSessions: false,
      forbidAdmin: false,
      action: AdminAuditAction.UNLOCK_USER,
      actorId: normalizeUuid(actorId),
    });
    return this.mapOutcome(outcome, 'USER_NOT_LOCKED', 'Chi mo khoa duoc tai khoan dang bi khoa');
  }

  /**
   * Chuyen trang thai co dieu kien (`updateMany` WHERE status = from): hai yeu cau song song thi dong
   * bi khoa hang, yeu cau sau doc lai dieu kien, khop 0 dong va nhan WRONG_STATE, nen chi mot lan
   * thanh cong va chi mot dong nhat ky. Khi khoa, bo sung dieu kien khong co vai ADMIN ngay trong
   * WHERE cua `updateMany` de chan ca race hai admin khoa cheo nhau. Khong nem loi HTTP trong giao
   * dich: tra ket qua roi map sau khi commit (cung ky luat voi AuthService). That bai thi khong ghi
   * gi, ke ca nhat ky.
   */
  private changeStatus(change: {
    targetId: string;
    from: UserStatus;
    to: UserStatus;
    bumpAuthVersion: boolean;
    revokeSessions: boolean;
    forbidAdmin: boolean;
    action: AdminAuditAction;
    actorId: string;
  }): Promise<StatusChangeOutcome> {
    return this.prisma.$transaction(async (transaction) => {
      if (change.forbidAdmin && change.actorId === change.targetId) {
        return { status: 'CANNOT_LOCK_SELF' };
      }

      const updated = await transaction.user.updateMany({
        where: {
          id: change.targetId,
          status: change.from,
          ...(change.forbidAdmin
            ? { userRoles: { none: { role: { code: RoleCode.ADMIN } } } }
            : {}),
        },
        data: {
          status: change.to,
          ...(change.bumpAuthVersion ? { authVersion: { increment: 1 } } : {}),
        },
      });
      if (updated.count === 0) {
        const exists = await transaction.user.findUnique({
          where: { id: change.targetId },
          select: {
            id: true,
            userRoles: { select: { role: { select: { code: true } } } },
          },
        });
        if (!exists) return { status: 'NOT_FOUND' };
        if (
          change.forbidAdmin &&
          exists.userRoles?.some(({ role }) => role.code === RoleCode.ADMIN)
        ) {
          return { status: 'CANNOT_LOCK_ADMIN' };
        }
        return { status: 'WRONG_STATE' };
      }

      const revoked = change.revokeSessions
        ? await transaction.refreshToken.updateMany({
            where: { userId: change.targetId, revokedAt: null },
            data: { revokedAt: new Date() },
          })
        : { count: 0 };

      // Metadata chi gom chuyen trang thai va so phien bi thu hoi: khong email, token hay than yeu cau.
      await transaction.auditLog.create({
        data: {
          actorUserId: change.actorId,
          action: change.action,
          entityType: AUDIT_ENTITY_USER,
          entityId: change.targetId,
          metadata: {
            fromStatus: change.from,
            toStatus: change.to,
            ...(change.revokeSessions ? { revokedSessions: revoked.count } : {}),
          },
        },
      });

      const user = await transaction.user.findUniqueOrThrow({
        where: { id: change.targetId },
        select: adminUserSelect,
      });
      return { status: 'CHANGED', user };
    });
  }

  async grantStaffRole(actorId: string, targetId: string): Promise<AdminUserResponse> {
    const normalizedTarget = targetId.trim().toLowerCase();
    const outcome = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string; status: UserStatus }[]>`
        SELECT id, status FROM public.users WHERE id = ${normalizedTarget}::uuid FOR UPDATE
      `;
      if (locked.length === 0) return { status: 'NOT_FOUND' as const };
      const target = await tx.user.findUnique({
        where: { id: normalizedTarget },
        select: {
          id: true,
          status: true,
          userRoles: { select: { role: { select: { code: true } } } },
        },
      });
      if (!target) return { status: 'NOT_FOUND' as const };
      if (target.status !== UserStatus.ACTIVE) return { status: 'USER_NOT_ACTIVE' as const };
      if (target.userRoles.some(({ role }) => role.code === RoleCode.ADMIN)) {
        return { status: 'CANNOT_ASSIGN_STAFF_TO_ADMIN' as const };
      }
      if (target.userRoles.some(({ role }) => role.code === RoleCode.STAFF)) {
        return { status: 'ALREADY_STAFF' as const };
      }
      const staffRole = await tx.role.findUniqueOrThrow({ where: { code: RoleCode.STAFF } });
      try {
        await tx.userRole.create({
          data: { userId: normalizedTarget, roleId: staffRole.id },
        });
      } catch (err) {
        if (isUniqueViolation(err)) return { status: 'ALREADY_STAFF' as const };
        throw err;
      }
      await tx.auditLog.create({
        data: {
          actorUserId: actorId,
          action: AdminAuditAction.GRANT_STAFF_ROLE,
          entityType: AUDIT_ENTITY_USER,
          entityId: normalizedTarget,
          metadata: { role: RoleCode.STAFF },
        },
      });
      const user = await tx.user.findUniqueOrThrow({
        where: { id: normalizedTarget },
        select: adminUserSelect,
      });
      return { status: 'CHANGED' as const, user };
    });

    if (outcome.status === 'NOT_FOUND') {
      throw new NotFoundException({
        error: 'USER_NOT_FOUND',
        message: 'Không tìm thấy tài khoản.',
      });
    }
    if (outcome.status === 'USER_NOT_ACTIVE') {
      throw new ConflictException({
        error: 'USER_NOT_ACTIVE',
        message: 'Chỉ cấp vai nhân viên cho tài khoản đang hoạt động.',
      });
    }
    if (outcome.status === 'CANNOT_ASSIGN_STAFF_TO_ADMIN') {
      throw new UnprocessableEntityException({
        error: 'CANNOT_ASSIGN_STAFF_TO_ADMIN',
        message: 'Không thể cấp thêm vai nhân viên (STAFF) cho tài khoản quản trị viên (ADMIN).',
      });
    }
    if (outcome.status === 'ALREADY_STAFF') {
      throw new ConflictException({
        error: 'ROLE_ALREADY_ASSIGNED',
        message: 'Tài khoản này đã có vai nhân viên (STAFF).',
      });
    }
    return this.toResponse(outcome.user);
  }

  async revokeStaffRole(actorId: string, targetId: string): Promise<AdminUserResponse> {
    const normalizedTarget = targetId.trim().toLowerCase();
    const outcome = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM public.users WHERE id = ${normalizedTarget}::uuid FOR UPDATE
      `;
      if (locked.length === 0) return { status: 'NOT_FOUND' as const };
      const target = await tx.user.findUnique({
        where: { id: normalizedTarget },
        select: {
          id: true,
          userRoles: { select: { roleId: true, role: { select: { code: true } } } },
        },
      });
      if (!target) return { status: 'NOT_FOUND' as const };
      const staffBinding = target.userRoles.find(({ role }) => role.code === RoleCode.STAFF);
      if (!staffBinding) return { status: 'NOT_STAFF' as const };

      const removed = await tx.userRole.deleteMany({
        where: { userId: normalizedTarget, roleId: staffBinding.roleId },
      });
      if (removed.count === 0) return { status: 'NOT_STAFF' as const };
      await tx.auditLog.create({
        data: {
          actorUserId: actorId,
          action: AdminAuditAction.REVOKE_STAFF_ROLE,
          entityType: AUDIT_ENTITY_USER,
          entityId: normalizedTarget,
          metadata: { role: RoleCode.STAFF },
        },
      });
      const user = await tx.user.findUniqueOrThrow({
        where: { id: normalizedTarget },
        select: adminUserSelect,
      });
      return { status: 'CHANGED' as const, user };
    });

    if (outcome.status === 'NOT_FOUND') {
      throw new NotFoundException({
        error: 'USER_NOT_FOUND',
        message: 'Không tìm thấy tài khoản.',
      });
    }
    if (outcome.status === 'NOT_STAFF') {
      throw new ConflictException({
        error: 'ROLE_NOT_ASSIGNED',
        message: 'Tài khoản này hiện không có vai nhân viên (STAFF).',
      });
    }
    return this.toResponse(outcome.user);
  }

  private mapOutcome(
    outcome: StatusChangeOutcome,
    wrongStateCode: string,
    wrongStateMessage: string,
  ): AdminUserResponse {
    switch (outcome.status) {
      case 'CHANGED':
        return this.toResponse(outcome.user);
      case 'NOT_FOUND':
        throw new NotFoundException('Khong tim thay nguoi dung');
      case 'CANNOT_LOCK_SELF':
        throw new UnprocessableEntityException({
          error: 'CANNOT_LOCK_SELF',
          message: 'Khong the tu khoa tai khoan cua chinh minh',
        });
      case 'CANNOT_LOCK_ADMIN':
        throw new UnprocessableEntityException({
          error: 'CANNOT_LOCK_ADMIN',
          message: 'Khong the khoa tai khoan quan tri vien',
        });
      case 'WRONG_STATE':
        throw new ConflictException({ error: wrongStateCode, message: wrongStateMessage });
    }
  }

  private toResponse(row: AdminUserRow): AdminUserResponse {
    return {
      id: row.id,
      email: row.email,
      status: row.status,
      roles: row.userRoles.map(({ role }) => role.code).sort(),
      emailVerifiedAt: row.emailVerifiedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
