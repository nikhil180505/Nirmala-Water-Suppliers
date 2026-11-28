import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { requireRole } from "../middleware/requireRole";
import { validate } from "../middleware/validate";
import {
  createOrder,
  getMyOrders,
  getOrderById,
  getSupplierOrders,
  acceptOrder,
  rejectOrder,
  dispatchOrder,
  markOrderArrived,
  startDelivering,
  completeOrder,
  cancelOrder,
  updatePaymentMethod,
  markPaymentReceived,
  getLiveLocation,
  setLiveLocationSharing,
  updateLiveLocation,
} from "../controllers/order.controller";
import {
  createOrderSchema,
  orderIdParamSchema,
  listMyOrdersQuerySchema,
  listSupplierOrdersQuerySchema,
  rejectOrderSchema,
  cancelOrderSchema,
  updatePaymentMethodSchema,
  completeOrderSchema,
  setLiveLocationSharingSchema,
  updateLiveLocationSchema,
} from "../validators/order.validators";

export const orderRouter = Router();

// Every order-related action requires being logged in — there's no
// anonymous or optional-auth path here, unlike public tanker browsing.
orderRouter.use(authenticate);

orderRouter.post("/", requireRole("CUSTOMER"), validate(createOrderSchema), createOrder);

// "/mine" and "/supplier/mine" registered before "/:id" so neither is
// swallowed by the id param.
orderRouter.get("/mine", requireRole("CUSTOMER"), validate(listMyOrdersQuerySchema), getMyOrders);
orderRouter.get(
  "/supplier/mine",
  requireRole("SUPPLIER"),
  validate(listSupplierOrdersQuerySchema),
  getSupplierOrders
);

// Supplier actions on a specific order — also registered before the plain
// "/:id" GET, though as two-segment paths they wouldn't actually collide.
orderRouter.post("/:id/accept", requireRole("SUPPLIER"), validate(orderIdParamSchema), acceptOrder);
orderRouter.post("/:id/reject", requireRole("SUPPLIER"), validate(rejectOrderSchema), rejectOrder);
orderRouter.post("/:id/dispatch", requireRole("SUPPLIER"), validate(orderIdParamSchema), dispatchOrder);
orderRouter.post("/:id/arrived", requireRole("SUPPLIER"), validate(orderIdParamSchema), markOrderArrived);
orderRouter.post(
  "/:id/start-delivery",
  requireRole("SUPPLIER"),
  validate(orderIdParamSchema),
  startDelivering
);
orderRouter.post("/:id/complete", requireRole("SUPPLIER"), validate(completeOrderSchema), completeOrder);
orderRouter.post("/:id/payment-method", requireRole("CUSTOMER"), validate(updatePaymentMethodSchema), updatePaymentMethod);
orderRouter.post("/:id/payment/received", requireRole("SUPPLIER"), validate(orderIdParamSchema), markPaymentReceived);
orderRouter.get("/:id/tracking", validate(orderIdParamSchema), getLiveLocation);
orderRouter.post("/:id/tracking", requireRole("SUPPLIER"), validate(setLiveLocationSharingSchema), setLiveLocationSharing);
orderRouter.put("/:id/tracking/location", requireRole("SUPPLIER"), validate(updateLiveLocationSchema), updateLiveLocation);

// Customer action on a specific order
orderRouter.post("/:id/cancel", requireRole("CUSTOMER"), validate(cancelOrderSchema), cancelOrder);

// Shared by CUSTOMER/SUPPLIER/ADMIN — which of them can actually see a
// given order is decided inside the service, not by role middleware here.
orderRouter.get("/:id", validate(orderIdParamSchema), getOrderById);
