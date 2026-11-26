import type { Notification } from '../../generated/prisma/client.js';
import type { NotificationResponse } from './dto/notification.dto.js';

export function toNotificationResponse(record: Notification): NotificationResponse {
  return {
    id: record.id,
    userId: record.userId,
    forAdmin: record.forAdmin,
    type: record.type,
    title: record.title,
    message: record.message,
    link: record.link,
    isRead: record.isRead,
    orderId: record.orderId,
    createdAt: record.createdAt.toISOString(),
  };
}
