import { apiClient } from "./apiClient";

export type PermissionState = "granted" | "denied" | "default" | "unsupported";

export interface PushStatusResponse {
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
  checkBrowserSupport(): boolean {
    if (typeof window === "undefined") return false;
    return "Notification" in window && "serviceWorker" in navigator;
  },

  getPermissionState(): PermissionState {
    if (!this.checkBrowserSupport()) return "unsupported";
    return Notification.permission as PermissionState;
  },

  async registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
    if (!this.checkBrowserSupport()) return null;
    try {
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      return reg;
    } catch (err) {
      console.warn("[PushNotifications] Service worker registration failed:", err);
      return null;
    }
  },

  getStoredToken(): string | null {
    if (typeof window === "undefined") return null;
    return localStorage.getItem("nws_push_device_token");
  },

  setStoredToken(token: string): void {
    if (typeof window === "undefined") return;
    localStorage.setItem("nws_push_device_token", token);
  },

  removeStoredToken(): void {
    if (typeof window === "undefined") return;
    localStorage.removeItem("nws_push_device_token");
  },

  async requestPermissionAndRegister(): Promise<{
    permission: PermissionState;
    token?: string;
    error?: string;
  }> {
    if (!this.checkBrowserSupport()) {
      return { permission: "unsupported", error: "Push notifications are not supported in this browser." };
    }

    return {
      permission: this.getPermissionState(),
      error: "Push delivery is not connected in this app yet. In-app order updates are still available.",
    };
  },

  async unregisterDevice(): Promise<boolean> {
    const token = this.getStoredToken();
    if (!token) return true;

    try {
      await apiClient.delete(`/api/notifications/devices/${encodeURIComponent(token)}`);
      this.removeStoredToken();
      return true;
    } catch (err) {
      console.warn("[PushNotifications] Failed to unregister device on backend:", err);
      return false;
    }
  },

  async getStatus(): Promise<PushStatusResponse> {
    const res = await apiClient.get<{ success: boolean; data: PushStatusResponse }>("/api/notifications/status");
    return res.data;
  },

  async sendTestPush(): Promise<{ success: boolean; message: string }> {
    const res = await apiClient.post<{ success: boolean; message: string }>("/api/notifications/test-push", {});
    return res;
  },
};
