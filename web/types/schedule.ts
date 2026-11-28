export type ScheduleFrequency = "ONE_TIME" | "DAILY" | "EVERY_TWO_DAYS" | "WEEKLY";
export type ScheduleStatus = "ACTIVE" | "PAUSED" | "CANCELLED" | "COMPLETED";

export interface ScheduledOccurrence {
  id: string;
  scheduleId: string;
  requestId: string | null;
  scheduledFor: string;
  status: "DISPATCHED" | "SKIPPED" | "FAILED";
  idempotencyKey: string;
  failureReason: string | null;
  createdAt: string;
  request?: {
    id: string;
    requestNumber: string;
    status: string;
    createdAt: string;
  } | null;
}

export interface DeliverySchedule {
  id: string;
  customerId: string;
  addressId: string;
  capacityId: string;
  waterTypeId: string;
  frequency: ScheduleFrequency;
  status: ScheduleStatus;
  startDate: string;
  endDate: string | null;
  deliveryTime: string;
  timeZone: string;
  nextRunAt: string;
  lastRunAt: string | null;
  createdAt: string;
  updatedAt: string;
  address: {
    id: string;
    label: string;
    formattedAddress: string;
    landmark?: string | null;
  };
  capacity: {
    id: string;
    label: string;
    liters: number;
  };
  waterType: {
    id: string;
    name: string;
  };
  occurrences: ScheduledOccurrence[];
}

export interface CreateScheduleInput {
  addressId: string;
  capacityId: string;
  waterTypeId: string;
  frequency: ScheduleFrequency;
  startDate: string;
  endDate?: string | null;
  deliveryTime: string;
}

export interface UpdateScheduleInput {
  status?: ScheduleStatus;
  deliveryTime?: string;
}
