import { createLogger, format, transports } from "winston";
import ServiceConfig from "../constants/config";

const environment = ServiceConfig.service.environment;

const serializeError = format((info) => {
  if (info.error instanceof Error) {
    info.error = { name: info.error.name, message: info.error.message, stack: info.error.stack };
  }
  return info;
});

const jsonLine = format.printf(({ timestamp, level, message, error, ...meta }) =>
  JSON.stringify({ timestamp, environment, level, severity: level, message, error, ...meta }),
);

export const logger = createLogger({
  level: ServiceConfig.logging.level,
  silent: environment === "test",
  transports: [new transports.Console()],
  format: format.combine(format.timestamp(), serializeError(), jsonLine),
});
