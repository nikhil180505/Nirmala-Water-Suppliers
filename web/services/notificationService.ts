import { apiClient } from "./apiClient";
import type { AppNotification } from "@/types/notification";

export const notificationService = {
  getMine: () =>
    apiClient
      .get<{ items: AppNotification[]; unreadCount: number }>("/api/notifications")
      .catch((err) => {
        if (err?.status === 404) return { items: [], unreadCount: 0 };
        throw err;
      }),
  markDisplayedRead: (ids: string[]) =>
    apiClient
      .patch<{ unreadCount: number }>("/api/notifications/read", { ids })
      .catch((err) => {
        if (err?.status === 404) return { unreadCount: 0 };
        throw err;
      }),
  markRead: (id: string) =>
    apiClient.patch<void>(`/api/notifications/${id}/read`, {}).catch((err) => {
      if (err?.status === 404) return;
      throw err;
    }),
};
