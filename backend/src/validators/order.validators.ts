import { z } from "zod";

export const createOrderSchema = z.object({
  body: z
    .object({
      tankerId: z.string().uuid("Invalid tanker id"),
      addressId: z.string().uuid("Invalid address id"),
      customerNote: z.string().trim().max(1000, "Delivery note must be under 1000 characters").optional(),
      scheduledDeliveryAt: z.coerce.date().optional(),
    })
    .refine((data) => !data.scheduledDeliveryAt || data.scheduledDeliveryAt > new Date(), {
      message: "scheduledDeliveryAt must be in the future",
      path: ["scheduledDeliveryAt"],
    }),
});

export const orderIdParamSchema = z.object({
  params: z.object({ id: z.string().uuid("Invalid order id") }),
});

export const listMyOrdersQuerySchema = z.object({
  query: z.object({
    page: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().positive().optional(),
  }),
});

export const ORDER_STATUS_VALUES = [
  "PENDING",
  "ACCEPTED",
  "REJECTED",
  "CANCELLED",
  "DISPATCHED",
  "ARRIVED",
  "DELIVERING",
  "COMPLETED",
] as const;

export const listSupplierOrdersQuerySchema = z.object({
  query: z.object({
    status: z.enum(ORDER_STATUS_VALUES).optional(),
    page: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().positive().optional(),
  }),
});

export const rejectOrderSchema = z.object({
  params: z.object({ id: z.string().uuid("Invalid order id") }),
  body: z.object({
    reason: z.string().min(3, "Reason must be at least 3 characters").max(500).optional(),
  }),
});

export const cancelOrderSchema = z.object({
  params: z.object({ id: z.string().uuid("Invalid order id") }),
  body: z.object({
    reason: z.string().min(3, "Reason must be at least 3 characters").max(500).optional(),
  }),
});


export const completeOrderSchema = z.object({
  params: z.object({ id: z.string().uuid("Invalid order id") }),
  body: z.object({
    latitude: z.coerce.number().min(-90).max(90),
    longitude: z.coerce.number().min(-180).max(180),
  }),
});

export const updatePaymentMethodSchema = z.object({
  params: z.object({ id: z.string().uuid("Invalid order id") }),
  body: z.object({ method: z.enum(["COD", "ONLINE"]) }),
});

export const setLiveLocationSharingSchema = z.object({
  params: z.object({ id: z.string().uuid("Invalid order id") }),
  body: z.object({
    enabled: z.boolean(),
    latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional(),
  }).refine((data) => !data.enabled || (data.latitude !== undefined && data.longitude !== undefined), {
    message: "Valid coordinates are required to enable location sharing.",
  }),
});

export const updateLiveLocationSchema = z.object({
  params: z.object({ id: z.string().uuid("Invalid order id") }),
  body: z.object({ latitude: z.coerce.number().min(-90).max(90), longitude: z.coerce.number().min(-180).max(180) }),
});
