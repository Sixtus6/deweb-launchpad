import { Response } from "express";
import { logger } from "./@logger";

/** Every reply uses the same envelope: { code, data, success }. */
export default class Echo {
  static Passed(res: Response, data: unknown): Response {
    return res.status(200).json({ code: 200, data, success: true });
  }

  static Error(res: Response, errors: object | string, error?: Error): Response {
    if (error instanceof Error) logger.error("request failed", { error });
    return res.status(400).json({ code: 400, data: { message: "unable to perform operation", errors }, success: false });
  }

  static NotFound(res: Response, errors: string): Response {
    return res.status(404).json({ code: 404, data: { message: "request not found", errors }, success: false });
  }

  static Forbidden(res: Response, errors: string): Response {
    return res.status(403).json({ code: 403, data: { message: "permission denied", errors }, success: false });
  }

  static Failed(res: Response, error?: Error): Response {
    if (error) logger.error("server error", { error });
    return res.status(500).json({ code: 500, data: { message: "error from server", errors: "try again" }, success: false });
  }
}
