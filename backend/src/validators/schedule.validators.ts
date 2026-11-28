import { z } from "zod";

export const createScheduleSchema = z.object({
  body: z.object({
    addressId: z.string().min(1, "Delivery address is required"),
    capacityId: z.string().min(1, "Tanker capacity is required"),
    waterTypeId: z.string().min(1, "Water type is required"),
    frequency: z.enum(["ONE_TIME", "DAILY", "EVERY_TWO_DAYS", "WEEKLY"]),
    startDate: z.string().min(1, "Start date is required"),
    endDate: z.string().optional().nullable(),
    deliveryTime: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Time must be in HH:MM 24-hour format (e.g. 09:00)")
      .default("09:00"),
  }),
});

export const updateScheduleSchema = z.object({
  body: z.object({
    status: z.enum(["ACTIVE", "PAUSED", "CANCELLED"]).optional(),
    deliveryTime: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Time must be in HH:MM 24-hour format (e.g. 09:00)")
      .optional(),
  }),
});

export type CreateScheduleInput = z.infer<typeof createScheduleSchema>["body"];
export type UpdateScheduleInput = z.infer<typeof updateScheduleSchema>["body"];
