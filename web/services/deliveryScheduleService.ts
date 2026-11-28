import { apiClient } from "./apiClient";
import type {
  DeliverySchedule,
  CreateScheduleInput,
  UpdateScheduleInput,
} from "@/types/schedule";

export const deliveryScheduleService = {
  create: async (input: CreateScheduleInput): Promise<DeliverySchedule> => {
    const res = await apiClient.post<{ schedule: DeliverySchedule }>(
      "/api/schedules",
      input
    );
    return res.schedule;
  },

  getMine: async (): Promise<DeliverySchedule[]> => {
    const res = await apiClient.get<{ schedules: DeliverySchedule[] }>(
      "/api/schedules/mine"
    );
    return res.schedules;
  },

  update: async (
    id: string,
    input: UpdateScheduleInput
  ): Promise<DeliverySchedule> => {
    const res = await apiClient.patch<{ schedule: DeliverySchedule }>(
      `/api/schedules/${id}`,
      input
    );
    return res.schedule;
  },

  skip: async (id: string): Promise<DeliverySchedule> => {
    const res = await apiClient.post<{ schedule: DeliverySchedule }>(
      `/api/schedules/${id}/skip`
    );
    return res.schedule;
  },

  deliverToday: async (id: string): Promise<{ schedule: DeliverySchedule; request: any }> => {
    return apiClient.post<{ schedule: DeliverySchedule; request: any }>(
      `/api/schedules/${id}/deliver-today`
    );
  },

  delete: async (id: string): Promise<void> => {
    await apiClient.delete(`/api/schedules/${id}`);
  },
};
