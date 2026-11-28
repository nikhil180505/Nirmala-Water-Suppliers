import { deviceTokenRepository, DeviceRegistration } from "../repositories/deviceToken.repository";
import { logger } from "../utils/logger";

export interface PushPayload {
  title: string;
  message: string;
  url?: string;
  data?: Record<string, unknown>;
}

export interface PushDeliveryResult {
  userId: string;
  targetCount: number;
  successCount: number;
  failureCount: number;
  provider: "web-push" | "in-app-broadcast" | "mock-delivery" | "standard-service-worker";
  timestamp: string;
}

export interface PushStatus {
  enabled: boolean;
  registeredDevices: number;
  platforms: string[];
  environment: {
    hasVapidKeys: boolean;
    hasFcmCredentials: boolean;
    mode: "unavailable" | "direct-web-push" | "standard-service-worker" | "pending-cloud-credentials";
  };
}

export const pushNotificationService = {
  async registerDevice(
    userId: string,
    token: string,
    platform: "web" | "android" | "ios" = "web",
    endpoint?: string,
    keys?: { p256dh?: string; auth?: string }
  ): Promise<DeviceRegistration> {
    if (!token || token.trim().length === 0) {
      throw new Error("Device token or subscription is required.");
    }
    if (!endpoint || !keys?.p256dh || !keys.auth) {
      throw new Error("A real browser push subscription is required.");
    }

    const reg = await deviceTokenRepository.register({
      userId,
      token: token.trim(),
      platform,
      endpoint,
      keys,
    });

    logger.info(`[PushNotifications] Registered device for user ${userId} on platform ${platform}`);
    return reg;
  },

  async unregisterDevice(userId: string, token: string): Promise<boolean> {
    const success = await deviceTokenRepository.unregister(userId, token.trim());
    logger.info(`[PushNotifications] Unregistered device for user ${userId}: ${success}`);
    return success;
  },

  async getStatus(userId: string): Promise<PushStatus> {
    const devices = await deviceTokenRepository.listForUser(userId);
    const platforms = Array.from(new Set(devices.map((d) => d.platform)));

    const hasVapid = Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
    const hasFcm = Boolean(process.env.FCM_SERVER_KEY || process.env.FIREBASE_CONFIG);

    const mode: PushStatus["environment"]["mode"] = "unavailable";

    return {
      enabled: false,
      registeredDevices: devices.length,
      platforms,
      environment: {
        hasVapidKeys: hasVapid,
        hasFcmCredentials: hasFcm,
        mode,
      },
    };
  },

  async sendToUser(userId: string, payload: PushPayload): Promise<PushDeliveryResult> {
    const devices = await deviceTokenRepository.listForUser(userId);
    const timestamp = new Date().toISOString();

    if (devices.length === 0) {
      logger.info(`[PushNotifications] No devices registered for user ${userId}. Notification queued in-app only.`);
      return {
        userId,
        targetCount: 0,
        successCount: 0,
        failureCount: 0,
        provider: "in-app-broadcast",
        timestamp,
      };
    }

    const hasVapid = Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
    if (!hasVapid) {
      logger.warn(`[PushNotifications] Push transport is not configured; skipped ${devices.length} device(s) for user ${userId}.`);
      return {
        userId,
        targetCount: devices.length,
        successCount: 0,
        failureCount: devices.length,
        provider: "in-app-broadcast",
        timestamp,
      };
    }

    // VAPID keys do not constitute a sender. Never report delivery until a
    // Web Push transport is installed and invoked here.
    logger.error(`[PushNotifications] VAPID is configured, but no Web Push transport is installed for "${payload.title}".`);

    return {
      userId,
      targetCount: devices.length,
      successCount: 0,
      failureCount: devices.length,
      provider: "in-app-broadcast",
      timestamp,
    };
  },

  async sendTestPush(userId: string): Promise<PushDeliveryResult> {
    return this.sendToUser(userId, {
      title: "NWS Live Updates Enabled! 🚰",
      message: "Push notifications are active. You will receive live tanker dispatch and arrival alerts.",
      url: "/orders",
      data: { type: "TEST_NOTIFICATION", timestamp: new Date().toISOString() },
    });
  },
};
