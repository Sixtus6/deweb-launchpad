import { rateLimit } from "express-rate-limit";
import ServiceConfig from "../../../constants/config";
import { logger } from "../../../helpers/@logger";

/** "Contact us" has its own, stricter limit per visitor IP: a few messages an hour. */
export const contactLimiterMD = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: ServiceConfig.contact.perIpPerHour,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res, _next, options) => {
    logger.warn("contact limit exceeded", { ip: req.ip });
    res.status(options.statusCode).json({
      code: 429,
      data: { message: "too many messages", errors: "you have sent several messages already: try again in an hour" },
      success: false,
    });
  },
});

export default contactLimiterMD;
