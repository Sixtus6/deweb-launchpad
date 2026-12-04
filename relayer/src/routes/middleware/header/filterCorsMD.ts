import cors from "cors";
import ServiceConfig from "../../../constants/config";

const allowedOrigins = new Set(ServiceConfig.cors.allowedOrigins);

/** Requests with no Origin (curl, server to server) are allowed; browsers must come from an allowed origin. */
export const isOriginAllowed = (origin?: string): boolean => !origin || allowedOrigins.has(origin);

export const filterCorsMD = cors({
  origin(origin, callback) {
    callback(null, isOriginAllowed(origin));
  },
  methods: ["GET", "POST", "OPTIONS"],
  allowedHeaders: ["content-type", "x-request-id"],
  maxAge: 3600,
  optionsSuccessStatus: 204,
});

export default filterCorsMD;
