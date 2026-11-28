import { deviceTokenRepository } from "../../src/repositories/deviceToken.repository";

describe("deviceTokenRepository", () => {
  beforeEach(() => {
    deviceTokenRepository._clearAllForTesting();
  });

  it("registers a device token for a user", async () => {
    const reg = await deviceTokenRepository.register({
      userId: "user-123",
      token: "push-token-abc",
      platform: "web",
      endpoint: "https://push.example.com/sub/1",
      keys: { p256dh: "key-p256", auth: "key-auth" },
    });

    expect(reg.userId).toBe("user-123");
    expect(reg.token).toBe("push-token-abc");
    expect(reg.platform).toBe("web");
    expect(reg.endpoint).toBe("https://push.example.com/sub/1");
    expect(reg.keys?.p256dh).toBe("key-p256");

    const count = await deviceTokenRepository.countForUser("user-123");
    expect(count).toBe(1);
  });

  it("updates existing registration on duplicate token without duplicating count", async () => {
    await deviceTokenRepository.register({
      userId: "user-123",
      token: "push-token-abc",
      platform: "web",
    });

    await deviceTokenRepository.register({
      userId: "user-123",
      token: "push-token-abc",
      platform: "web",
      endpoint: "https://push.example.com/updated",
    });

    const list = await deviceTokenRepository.listForUser("user-123");
    expect(list.length).toBe(1);
    expect(list[0].endpoint).toBe("https://push.example.com/updated");
  });

  it("registers multiple devices across platforms for the same user", async () => {
    await deviceTokenRepository.register({
      userId: "user-multidevice",
      token: "web-token",
      platform: "web",
    });
    await deviceTokenRepository.register({
      userId: "user-multidevice",
      token: "android-token",
      platform: "android",
    });

    const devices = await deviceTokenRepository.listForUser("user-multidevice");
    expect(devices.length).toBe(2);
    expect(devices.map((d) => d.platform)).toEqual(expect.arrayContaining(["web", "android"]));
  });

  it("unregisters a specific device token", async () => {
    await deviceTokenRepository.register({
      userId: "user-unreg",
      token: "tok-1",
      platform: "web",
    });
    await deviceTokenRepository.register({
      userId: "user-unreg",
      token: "tok-2",
      platform: "android",
    });

    const removed = await deviceTokenRepository.unregister("user-unreg", "tok-1");
    expect(removed).toBe(true);

    const remaining = await deviceTokenRepository.listForUser("user-unreg");
    expect(remaining.length).toBe(1);
    expect(remaining[0].token).toBe("tok-2");
  });

  it("returns false when unregistering a non-existent token", async () => {
    const removed = await deviceTokenRepository.unregister("user-none", "nonexistent-token");
    expect(removed).toBe(false);
  });

  it("clears all tokens for a user on request", async () => {
    await deviceTokenRepository.register({
      userId: "user-clear",
      token: "tok-a",
      platform: "web",
    });
    await deviceTokenRepository.register({
      userId: "user-clear",
      token: "tok-b",
      platform: "ios",
    });

    await deviceTokenRepository.clearForUser("user-clear");
    const count = await deviceTokenRepository.countForUser("user-clear");
    expect(count).toBe(0);
  });
});
