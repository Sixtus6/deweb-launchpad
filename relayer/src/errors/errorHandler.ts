import { NextFunction, Request, Response } from "express";
import Echo from "../helpers/@response";
import { logger } from "../helpers/@logger";
import ErrorManager from "./errManager";

function generalError(error: unknown, req: Request, res: Response, _next: NextFunction) {
  if (error instanceof SyntaxError && "body" in error) return Echo.Error(res, "invalid request body");
  if (error instanceof ErrorManager && error.isSafe) return Echo.Error(res, error.message);
  logger.error("unhandled request error", { error, path: req.originalUrl, method: req.method });
  return Echo.Failed(res, error instanceof Error ? error : undefined);
}

function invalidRoute(req: Request, res: Response) {
  return Echo.NotFound(res, `route ${req.originalUrl} was not found`);
}

export default [generalError, invalidRoute];
