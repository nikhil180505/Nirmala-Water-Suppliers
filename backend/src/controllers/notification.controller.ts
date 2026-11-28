import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { AppError } from "../utils/AppError";
import * as notificationRepo from "../repositories/notification.repository";
import { pushNotificationService } from "../services/pushNotification.service";

export const listMyNotifications = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const [items, unreadCount] = await Promise.all([
    notificationRepo.listForUser(req.user.userId),
    notificationRepo.unreadCount(req.user.userId),
  ]);
  res.status(200).json({ success: true, data: { items, unreadCount } });
});

export const markNotificationRead = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const updated = await notificationRepo.markRead(req.user.userId, req.params.id);
  if (updated.count === 0) throw AppError.notFound("Notification not found.");
  res.status(200).json({ success: true, message: "Notification marked as read." });
});

export const markNotificationsRead = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  await notificationRepo.markManyRead(req.user.userId, req.body.ids);
  const unreadCount = await notificationRepo.unreadCount(req.user.userId);
  res.status(200).json({ success: true, data: { unreadCount } });
});

export const registerDeviceToken = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const { token, platform, endpoint, keys } = req.body;
  const registration = await pushNotificationService.registerDevice(
    req.user.userId,
    token,
    platform,
    endpoint,
    keys
  );
  res.status(200).json({
    success: true,
    message: "Device registered for push notifications.",
    data: registration,
  });
});

export const unregisterDeviceToken = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const { token } = req.params;
  const removed = await pushNotificationService.unregisterDevice(req.user.userId, token);
  res.status(200).json({
    success: true,
    message: removed ? "Device unregistered successfully." : "Device was not registered.",
    data: { removed },
  });
});

export const getPushNotificationStatus = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const status = await pushNotificationService.getStatus(req.user.userId);
  res.status(200).json({ success: true, data: status });
});

export const sendTestPushNotification = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw AppError.unauthorized();
  const result = await pushNotificationService.sendTestPush(req.user.userId);
  const delivered = result.successCount > 0;
  res.status(delivered ? 200 : 503).json({
    success: delivered,
    message: delivered
      ? "Test push notification sent."
      : "Push delivery is unavailable; in-app notifications remain active.",
    data: result,
  });
});
