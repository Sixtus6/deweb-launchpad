import "express-async-errors"; // send errors thrown in async handlers to the error handler
import crypto from "crypto";
import path from "path";
import express, { Express } from "express";
import { Server } from "http";
import helmet from "helmet";
import morgan from "morgan";
import { rateLimit } from "express-rate-limit";
import routes from "./routes/routes";
import errorHandler from "./errors/errorHandler";
import { logger } from "./helpers/@logger";
import ServiceConfig, { validateConfig } from "./constants/config";

validateConfig();

const { port, environment, routePrefix, trustProxyCount } = ServiceConfig.service;

const app: Express = express();
app.disable("x-powered-by");
app.set("trust proxy", trustProxyCount);

app.use((req, res, next) => {
  const requestId = req.get("x-request-id") || crypto.randomUUID();
  req.headers["x-request-id"] = requestId;
  res.setHeader("x-request-id", requestId);
  next();
});

const limiter = rateLimit({
  windowMs: ServiceConfig.rateLimit.requestDelayMinutes * 60 * 1000,
  limit: ServiceConfig.rateLimit.requestLimit,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res, _next, options) => {
    logger.warn("rate limit exceeded", { path: req.originalUrl, method: req.method, ip: req.ip });
    res.status(options.statusCode).json({
      code: 429,
      data: { message: "too many requests", errors: "rate limit exceeded" },
      success: false,
    });
  },
});

if (environment !== "test") app.use(morgan(ServiceConfig.logging.format));
app.use(helmet());
// 2 MB: a Pro site (up to 1,000,000 bytes) arrives base64-encoded (about 1.34 MB) inside the JSON body
app.use(express.json({ limit: "2mb" }));
app.use(limiter);

app.use(routePrefix, routes());
// The owner's Contact us inbox page (built by `npm run build:inbox` in web/). It lives here, on the relayer's own
// address, and never on the shared tapekit.org address, where any launched site could ask the owner's wallet for
// the same key signature under the same name. Unlocking still needs the wallet that holds the inbox.
app.use("/inbox", express.static(path.resolve("public/inbox"), { index: "index.html", maxAge: 0 }));
app.use(errorHandler);

export const startServer = (listenPort: number = port): Server =>
  app.listen(listenPort, () => {
    logger.info(`relayer listening on http://localhost:${listenPort}${routePrefix}`, { port: listenPort, environment });
  });

let server: Server | undefined;
if (environment !== "test") server = startServer(port);

export { app, server };
export default app;
