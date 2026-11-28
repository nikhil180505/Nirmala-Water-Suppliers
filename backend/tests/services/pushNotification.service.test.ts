import { pushNotificationService } from "../../src/services/pushNotification.service";
import { deviceTokenRepository } from "../../src/repositories/deviceToken.repository";

describe("pushNotificationService", () => {
  beforeEach(() => {
    deviceTokenRepository._clearAllForTesting();
  });

  const registerWebDevice = (userId: string, token: string) => pushNotificationService.registerDevice(
    userId,
    token,
    "web",
    `https://push.example.com/${token}`,
    { p256dh: "test-p256dh", auth: "test-auth" },
  );

  it("registers a device and returns the registration record", async () => {
    const reg = await pushNotificationService.registerDevice(
      "user-svc-1",
      "valid-token-12345",
      "web",
      "https://push.example.com/endpoint",
      { p256dh: "test-p256dh", auth: "test-auth" },
    );

    expect(reg.userId).toBe("user-svc-1");
    expect(reg.token).toBe("valid-token-12345");
    expect(reg.platform).toBe("web");
  });

  it("throws an error if an empty token is supplied", async () => {
    await expect(
      pushNotificationService.registerDevice("user-svc-1", "   ", "web")
    ).rejects.toThrow("Device token or subscription is required.");
  });

  it("returns push status showing registered devices and platform breakdown", async () => {
    await registerWebDevice("user-stat", "tok-web");

    const status = await pushNotificationService.getStatus("user-stat");
    expect(status.enabled).toBe(false);
    expect(status.registeredDevices).toBe(1);
    expect(status.platforms).toEqual(["web"]);
    expect(status.environment.mode).toBe("unavailable");
    expect(status.environment).toBeDefined();
    expect(typeof status.environment.hasVapidKeys).toBe("boolean");
  });

  it("returns disabled status when no devices are registered", async () => {
    const status = await pushNotificationService.getStatus("user-empty");
    expect(status.enabled).toBe(false);
    expect(status.registeredDevices).toBe(0);
    expect(status.platforms).toEqual([]);
  });

  it("unregisters device token cleanly", async () => {
    await registerWebDevice("user-stat", "tok-rm");
    const removed = await pushNotificationService.unregisterDevice("user-stat", "tok-rm");
    expect(removed).toBe(true);

    const status = await pushNotificationService.getStatus("user-stat");
    expect(status.registeredDevices).toBe(0);
  });

  it("handles push delivery gracefully when user has no registered devices", async () => {
    const result = await pushNotificationService.sendToUser("user-none", {
      title: "Order Update",
      message: "Tanker has arrived",
    });

    expect(result.userId).toBe("user-none");
    expect(result.targetCount).toBe(0);
    expect(result.successCount).toBe(0);
    expect(result.provider).toBe("in-app-broadcast");
  });

  it("does not claim push delivery when no push transport is installed", async () => {
    await registerWebDevice("user-deliver", "tok-active-1");

    const result = await pushNotificationService.sendToUser("user-deliver", {
      title: "Delivery Arrived",
      message: "Water tanker is at your gate",
      url: "/orders/ord-123",
    });

    expect(result.userId).toBe("user-deliver");
    expect(result.targetCount).toBe(1);
    expect(result.successCount).toBe(0);
    expect(result.failureCount).toBe(1);
    expect(result.provider).toBe("in-app-broadcast");
  });

  it("reports test push as unavailable when no sender is configured", async () => {
    await registerWebDevice("user-test", "tok-web");
    const result = await pushNotificationService.sendTestPush("user-test");

    expect(result.userId).toBe("user-test");
    expect(result.successCount).toBe(0);
    expect(result.failureCount).toBe(1);
    expect(result.targetCount).toBe(1);
  });

  it("rejects placeholder tokens that have no real browser subscription", async () => {
    await expect(pushNotificationService.registerDevice("user-fake", "synthetic-token", "web"))
      .rejects.toThrow("A real browser push subscription is required.");
  });
});
