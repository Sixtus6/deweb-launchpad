import { logger } from "../helpers/@logger";

/** An error whose message is safe to show the user when isSafe is true. */
export default class ErrorManager extends Error {
  isSafe: boolean;

  constructor(message: string, isSafe: boolean, cause?: unknown) {
    super(message);
    this.isSafe = isSafe;
    Object.setPrototypeOf(this, ErrorManager.prototype);
    logger.error(message, cause ? { error: cause } : undefined);
  }
}
