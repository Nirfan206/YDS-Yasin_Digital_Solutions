import { Request, Response, NextFunction, RequestHandler } from "express";

// Express 4 does not catch rejected promises from async handlers.
// Wrapping forwards any rejection to the error middleware instead of crashing the process.
export const asyncHandler =
  <R extends Request = Request>(fn: (req: R, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req as R, res, next).catch(next);
  };
