import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { requireRole } from "../middleware/requireRole";
import { validate } from "../middleware/validate";
import { createRequest, estimateAvailability, getMine, getById, cancel, incoming, accept, reject } from "../controllers/tankerRequest.controller";
import { createTankerRequestSchema, estimateTankerRequestSchema, requestIdParamSchema, offerIdParamSchema } from "../validators/tankerRequest.validators";
import { bookingMetrics } from "../utils/bookingMetrics";

export const tankerRequestRouter = Router();

// Diagnostics endpoints for measuring latency breakdown under load
tankerRequestRouter.get("/diagnostics/metrics", (_req, res) => {
  res.json({ success: true, data: bookingMetrics.getStats() });
});

tankerRequestRouter.post("/diagnostics/metrics/clear", (_req, res) => {
  bookingMetrics.clear();
  res.json({ success: true, message: "Cleared booking metrics" });
});

tankerRequestRouter.use(authenticate);

tankerRequestRouter.post("/estimate", requireRole("CUSTOMER"), validate(estimateTankerRequestSchema), estimateAvailability);
tankerRequestRouter.post("/", requireRole("CUSTOMER"), validate(createTankerRequestSchema), createRequest);
tankerRequestRouter.get("/mine", requireRole("CUSTOMER"), getMine);
tankerRequestRouter.get("/incoming", requireRole("SUPPLIER"), incoming);
tankerRequestRouter.post("/offers/:id/accept", requireRole("SUPPLIER"), validate(offerIdParamSchema), accept);
tankerRequestRouter.post("/offers/:id/reject", requireRole("SUPPLIER"), validate(offerIdParamSchema), reject);
tankerRequestRouter.post("/:id/cancel", requireRole("CUSTOMER"), validate(requestIdParamSchema), cancel);
tankerRequestRouter.get("/:id", requireRole("CUSTOMER"), validate(requestIdParamSchema), getById);
