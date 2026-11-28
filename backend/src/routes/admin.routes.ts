import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { requireRole } from "../middleware/requireRole";
import { validate } from "../middleware/validate";
import {
  getDashboard,
  getRevenueAnalytics,
  getFleetPerformance,
  listCustomers,
  getCustomerById,
  setCustomerPremiumPaymentTerm,
  getPremiumReceivables,
  getPremiumCustomerLedger,
  recordPremiumCustomerPayment,
  generatePremiumCustomerInvoice,
  getDeliveryCapacityConfig,
  updateDeliveryCapacityConfig,
  listAllOrders,
  suspendUser,
  unsuspendUser,
  listBroadcastRequests,
  suspendSupplier,
  unsuspendSupplier,
} from "../controllers/admin.controller";
import {
  listCustomersQuerySchema,
  customerIdParamSchema,
  customerPremiumTermSchema,
  premiumReceivablesQuerySchema,
  premiumPaymentSchema,
  premiumInvoiceSchema,
  deliveryCapacityConfigSchema,
  listAllOrdersQuerySchema,
  userIdParamSchema,
  listTankerRequestsQuerySchema,
} from "../validators/admin.validators";
import { supplierIdParamSchema } from "../validators/supplier.validators";
import { fleetPerformanceQuerySchema } from "../validators/analytics.validators";

export const adminRouter = Router();

// Every route in this router is ADMIN-only, applied once here.
adminRouter.use(authenticate, requireRole("ADMIN"));

adminRouter.get("/dashboard", getDashboard);
adminRouter.get("/analytics/revenue", getRevenueAnalytics);
adminRouter.get("/analytics/fleet", validate(fleetPerformanceQuerySchema), getFleetPerformance);

adminRouter.get("/customers", validate(listCustomersQuerySchema), listCustomers);
adminRouter.get("/customers/:id", validate(customerIdParamSchema), getCustomerById);
adminRouter.patch("/customers/:id/premium", validate(customerPremiumTermSchema), setCustomerPremiumPaymentTerm);
adminRouter.get("/premium/receivables", validate(premiumReceivablesQuerySchema), getPremiumReceivables);
adminRouter.get("/premium/customers/:id", validate(customerIdParamSchema), getPremiumCustomerLedger);
adminRouter.post("/premium/customers/:id/payments", validate(premiumPaymentSchema), recordPremiumCustomerPayment);
adminRouter.post("/premium/customers/:id/invoices", validate(premiumInvoiceSchema), generatePremiumCustomerInvoice);
adminRouter.get("/delivery-capacity", getDeliveryCapacityConfig);
adminRouter.patch("/delivery-capacity", validate(deliveryCapacityConfigSchema), updateDeliveryCapacityConfig);

adminRouter.get("/orders", validate(listAllOrdersQuerySchema), listAllOrders);

adminRouter.get("/requests", validate(listTankerRequestsQuerySchema), listBroadcastRequests);

adminRouter.patch("/users/:id/suspend", validate(userIdParamSchema), suspendUser);
adminRouter.patch("/users/:id/unsuspend", validate(userIdParamSchema), unsuspendUser);

adminRouter.patch("/suppliers/:id/suspend", validate(supplierIdParamSchema), suspendSupplier);
adminRouter.patch("/suppliers/:id/unsuspend", validate(supplierIdParamSchema), unsuspendSupplier);

// NOTE: supplier/tanker management (list, approve, reject) already live
// under /api/suppliers and /api/tankers (Steps 5 & 6) — not duplicated
// here. Tanker capacity/water-type ("pricing") management lives under
// /api/tankers/capacities and /api/tankers/water-types (also ADMIN-only).
// Review moderation is deferred to Step 13, once reviews exist. There is
// no Complaint model in the approved schema, so complaint management isn't
// implemented — flag if you'd like that entity added.
