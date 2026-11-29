import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { NotificationType } from '../../src/generated/prisma/enums.js';

export const SAMPLE_NOTIFICATIONS = [
  {
    eventKey: 'legacy:00000000-0000-4000-9000-000000000001',
    forAdmin: true,
    type: NotificationType.SYSTEM,
    title: 'Chào mừng bạn đến với hệ thống quản trị F.R.E.Y.A.',
    message: 'Hệ thống quản lý bán hàng và thông báo đã sẵn sàng hoạt động.',
    link: '/admin',
    isRead: false,
  },
];

export async function seedNotifications(prisma: PrismaClient): Promise<{ notifications: number }> {
  const admins = await prisma.user.findMany({
    where: { status: 'ACTIVE', userRoles: { some: { role: { code: 'ADMIN' } } } },
    select: { id: true },
  });
  const data = admins.flatMap(({ id: userId }) =>
    SAMPLE_NOTIFICATIONS.map((notification) => ({ ...notification, userId })),
  );
  if (data.length) await prisma.notification.createMany({ data, skipDuplicates: true });
  return { notifications: data.length };
}
