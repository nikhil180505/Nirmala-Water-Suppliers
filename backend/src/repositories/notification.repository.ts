import { prisma } from "../config/prisma";

export function listForUser(userId: string) {
  return prisma.notification.findMany({
    where: { userId },
    select: { id: true, title: true, message: true, type: true, isRead: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
}

export async function unreadCount(userId: string) {
  return prisma.notification.count({ where: { userId, isRead: false } });
}

export function markRead(userId: string, notificationId: string) {
  return prisma.notification.updateMany({ where: { id: notificationId, userId }, data: { isRead: true } });
}

export function markManyRead(userId: string, notificationIds: string[]) {
  if (notificationIds.length === 0) return Promise.resolve({ count: 0 });
  return prisma.notification.updateMany({
    where: { id: { in: notificationIds }, userId, isRead: false },
    data: { isRead: true },
  });
}
