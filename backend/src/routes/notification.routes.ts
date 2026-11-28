import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { validate } from "../middleware/validate";
import { z } from "zod";
import {
  listMyNotifications,
  markNotificationRead,
  markNotificationsRead,
  registerDeviceToken,
  unregisterDeviceToken,
  getPushNotificationStatus,
  sendTestPushNotification,
} from "../controllers/notification.controller";

export const notificationRouter = Router();
notificationRouter.use(authenticate);

// In-app notifications
notificationRouter.get("/", listMyNotifications);
notificationRouter.patch(
  "/read",
  validate(z.object({ body: z.object({ ids: z.array(z.string().uuid()).max(50) }) })),
  markNotificationsRead
);
notificationRouter.patch(
  "/:id/read",
  validate(z.object({ params: z.object({ id: z.string().uuid() }) })),
  markNotificationRead
);

// Push device registration & status
notificationRouter.get("/status", getPushNotificationStatus);
notificationRouter.post(
  "/devices",
  validate(
    z.object({
      body: z.object({
        token: z.string().min(1).max(2048),
        platform: z.enum(["web", "android", "ios"]).optional().default("web"),
        endpoint: z.string().url().optional(),
        keys: z
          .object({
            p256dh: z.string().optional(),
            auth: z.string().optional(),
          })
          .optional(),
      }),
    })
  ),
  registerDeviceToken
);
notificationRouter.delete(
  "/devices/:token",
  validate(z.object({ params: z.object({ token: z.string().min(1) }) })),
  unregisterDeviceToken
);
notificationRouter.post("/test-push", sendTestPushNotification);
