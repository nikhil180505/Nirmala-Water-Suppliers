import { Router } from "express";
import { healthRouter } from "./health.routes";
import { authRouter } from "./auth.routes";
import { supplierRouter } from "./supplier.routes";
import { tankerRouter } from "./tanker.routes";
import { addressRouter } from "./address.routes";
import { orderRouter } from "./order.routes";
import { adminRouter } from "./admin.routes";
import { reviewRouter } from "./review.routes";
import { tankerRequestRouter } from "./tankerRequest.routes";
import { notificationRouter } from "./notification.routes";
import { bootstrapRouter } from "./bootstrap.routes";
import { deliveryScheduleRouter } from "./deliverySchedule.routes";

export const apiRouter = Router();

apiRouter.use("/health", healthRouter);
apiRouter.use("/admin-bootstrap", bootstrapRouter);
apiRouter.use("/auth", authRouter);
apiRouter.use("/suppliers", supplierRouter);
apiRouter.use("/tankers", tankerRouter);
apiRouter.use("/addresses", addressRouter);
apiRouter.use("/orders", orderRouter);
apiRouter.use("/admin", adminRouter);
apiRouter.use("/reviews", reviewRouter);
apiRouter.use("/tanker-requests", tankerRequestRouter);
apiRouter.use("/notifications", notificationRouter);
apiRouter.use("/schedules", deliveryScheduleRouter);
