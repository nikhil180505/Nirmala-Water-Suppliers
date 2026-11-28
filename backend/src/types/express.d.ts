import { UserRole } from "@prisma/client";

// Augments Express's Request type so `req.user` is known and type-checked
// everywhere after the `authenticate` middleware has run, instead of every
// controller needing to cast `req.user as any`.
declare global {
  namespace Express {
    interface Request {
      user?: {
        userId: string;
        role: UserRole;
      };
    }
  }
}

export {};
