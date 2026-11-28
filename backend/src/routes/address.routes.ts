import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { requireRole } from "../middleware/requireRole";
import { validate } from "../middleware/validate";
import {
  createAddress,
  createTemporaryAddress,
  getMyAddresses,
  updateAddress,
  deleteAddress,
  setDefaultAddress,
} from "../controllers/address.controller";
import {
  createAddressSchema,
  updateAddressSchema,
  addressIdParamSchema,
} from "../validators/address.validators";

export const addressRouter = Router();

// Every route here is CUSTOMER-only, so it's applied once at the router
// level rather than repeated on each route.
addressRouter.use(authenticate, requireRole("CUSTOMER"));

addressRouter.post("/", validate(createAddressSchema), createAddress);
addressRouter.post("/temporary", validate(createAddressSchema), createTemporaryAddress);
addressRouter.get("/", getMyAddresses);
addressRouter.put("/:id", validate(updateAddressSchema), updateAddress);
addressRouter.delete("/:id", validate(addressIdParamSchema), deleteAddress);
addressRouter.patch("/:id/default", validate(addressIdParamSchema), setDefaultAddress);
