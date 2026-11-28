import { z } from "zod";
import { ORDER_STATUS_VALUES } from "./order.validators";

export const listCustomersQuerySchema = z.object({
  query: z.object({
    page: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().positive().optional(),
  }),
});

export const customerIdParamSchema = z.object({
  params: z.object({ id: z.string().uuid("Invalid customer id") }),
});

export const customerPremiumTermSchema = z.object({
  params: z.object({ id: z.string().uuid("Invalid customer id") }),
  body: z.object({
    paymentTermDays: z.number().int().min(1).max(120).nullable().optional(),
    creditLimit: z.number().finite().min(0).max(100000000).nullable().optional(),
    bookingsSuspended: z.boolean().optional(),
  }).refine((body) => Object.keys(body).length > 0, "Provide at least one premium account setting."),
});

export const premiumReceivablesQuerySchema = z.object({
  query: z.object({
    page: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().positive().max(100).optional(),
    search: z.string().trim().max(120).optional(),
  }),
});

export const premiumPaymentSchema = z.object({
  params: z.object({ id: z.string().uuid("Invalid customer id") }),
  body: z.object({
    amount: z.coerce.number().finite().positive().max(100000000),
    method: z.enum(["CASH", "UPI", "BANK_TRANSFER", "CHEQUE", "OTHER"]),
    paymentDate: z.string().datetime().optional(),
    referenceId: z.string().trim().max(160).optional(),
    notes: z.string().trim().max(1000).optional(),
    invoiceIds: z.array(z.string().uuid()).max(50).optional(),
  }),
});

export const premiumInvoiceSchema = z.object({
  params: z.object({ id: z.string().uuid("Invalid customer id") }),
  body: z.object({
    periodStart: z.string().datetime(),
    periodEnd: z.string().datetime(),
    notes: z.string().trim().max(1000).optional(),
  }).refine((body) => new Date(body.periodEnd) > new Date(body.periodStart), {
    message: "Invoice period end must be after its start.",
  }),
});

export const deliveryCapacityConfigSchema = z.object({
  body: z.object({
    tankerCapacityLiters: z.coerce.number().int().positive().max(100000),
    dailyTripsPerTanker: z.coerce.number().int().positive().max(1000),
    planningWindowDays: z.coerce.number().int().positive().max(60),
  }),
});

export const userIdParamSchema = z.object({
  params: z.object({ id: z.string().uuid("Invalid user id") }),
});

export const listAllOrdersQuerySchema = z.object({
  query: z.object({
    status: z.enum(ORDER_STATUS_VALUES).optional(),
    customerId: z.string().uuid("Invalid customer id").optional(),
    supplierId: z.string().uuid("Invalid supplier id").optional(),
    page: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().positive().optional(),
  }),
});

export const listTankerRequestsQuerySchema = z.object({
  query: z.object({
    status: z.enum(["SEARCHING", "ACCEPTED", "EXPIRED", "CANCELLED"]).optional(),
    customerId: z.string().uuid("Invalid customer id").optional(),
    page: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().positive().optional(),
  }),
});
