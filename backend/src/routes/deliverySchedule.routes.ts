import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { requireRole } from "../middleware/requireRole";
import { requireSchedulerAuth } from "../middleware/requireSchedulerAuth";
import { validate } from "../middleware/validate";
import {
  createScheduleSchema,
  updateScheduleSchema,
} from "../validators/schedule.validators";
import {
  createSchedule,
  getMySchedules,
  updateSchedule,
  skipNextOccurrence,
  deleteSchedule,
  deliverToday,
  processDueSchedules,
} from "../controllers/deliverySchedule.controller";

export const deliveryScheduleRouter = Router();

// Customer-only endpoints
deliveryScheduleRouter.post(
  "/",
  authenticate,
  requireRole("CUSTOMER"),
  validate(createScheduleSchema),
  createSchedule
);

deliveryScheduleRouter.get(
  "/mine",
  authenticate,
  requireRole("CUSTOMER"),
  getMySchedules
);

deliveryScheduleRouter.patch(
  "/:id",
  authenticate,
  requireRole("CUSTOMER"),
  validate(updateScheduleSchema),
  updateSchedule
);

deliveryScheduleRouter.post(
  "/:id/skip",
  authenticate,
  requireRole("CUSTOMER"),
  skipNextOccurrence
);

deliveryScheduleRouter.post(
  "/:id/deliver-today",
  authenticate,
  requireRole("CUSTOMER"),
  deliverToday
);

deliveryScheduleRouter.delete(
  "/:id",
  authenticate,
  requireRole("CUSTOMER"),
  deleteSchedule
);

// Internal/Admin/Cron dispatch processor
deliveryScheduleRouter.post(
  "/process-due",
  requireSchedulerAuth,
  processDueSchedules
);
