// Generic request validator. Pass a Zod schema shaped like the parts of
// the request you want validated; on success, req.body/query/params are
// REPLACED with the parsed (and thus type-coerced/defaulted) values.
//
// Usage:
//   const schema = z.object({ body: createTankerSchema });
//   router.post("/tankers", validate(schema), createTanker);

import { NextFunction, Request, Response } from "express";
import { AnyZodObject, ZodError } from "zod";
import { AppError } from "../utils/AppError";

export function validate(schema: AnyZodObject) {
  return (req: Request, _res: Response, next: NextFunction) => {
    try {
      const parsed = schema.parse({
        body: req.body,
        query: req.query,
        params: req.params,
      });

      if (parsed.body) req.body = parsed.body;
      if (parsed.query) req.query = parsed.query;
      if (parsed.params) req.params = parsed.params;

      return next();
    } catch (err) {
      if (err instanceof ZodError) {
        const message = err.errors
          .map((e) => `${e.path.join(".")}: ${e.message}`)
          .join("; ");
        return next(AppError.badRequest(message));
      }
      return next(err);
    }
  };
}
