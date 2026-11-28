export interface DeviceRegistration {
  userId: string;
  token: string;
  platform: "web" | "android" | "ios";
  endpoint?: string;
  keys?: {
    p256dh?: string;
    auth?: string;
  };
  createdAt: Date;
  lastSeenAt: Date;
}

// In-memory persistent registry across current process life
const deviceStore = new Map<string, DeviceRegistration>();

export const deviceTokenRepository = {
  async register(data: {
    userId: string;
    token: string;
    platform: "web" | "android" | "ios";
    endpoint?: string;
    keys?: { p256dh?: string; auth?: string };
  }): Promise<DeviceRegistration> {
    const key = `${data.userId}:${data.token}`;
    const record: DeviceRegistration = {
      userId: data.userId,
      token: data.token,
      platform: data.platform,
      endpoint: data.endpoint,
      keys: data.keys,
      createdAt: deviceStore.get(key)?.createdAt ?? new Date(),
      lastSeenAt: new Date(),
    };
    deviceStore.set(key, record);
    return record;
  },

  async unregister(userId: string, token: string): Promise<boolean> {
    const key = `${userId}:${token}`;
    return deviceStore.delete(key);
  },

  async listForUser(userId: string): Promise<DeviceRegistration[]> {
    const results: DeviceRegistration[] = [];
    for (const record of deviceStore.values()) {
      if (record.userId === userId) {
        results.push(record);
      }
    }
    return results;
  },

  async countForUser(userId: string): Promise<number> {
    let count = 0;
    for (const record of deviceStore.values()) {
      if (record.userId === userId) count++;
    }
    return count;
  },

  async clearForUser(userId: string): Promise<void> {
    for (const [key, record] of deviceStore.entries()) {
      if (record.userId === userId) {
        deviceStore.delete(key);
      }
    }
  },

  _clearAllForTesting(): void {
    deviceStore.clear();
  },
};
