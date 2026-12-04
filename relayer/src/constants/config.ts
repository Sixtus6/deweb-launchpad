import "dotenv/config";

const nodeEnv = process.env.NODE_ENV ?? "development";

const parseNumber = (value: string | undefined, fallback: number): number => {
  const parsed = Number(value);
  return value !== undefined && value !== "" && Number.isFinite(parsed) ? parsed : fallback;
};

const parseCsv = (value: string | undefined): string[] =>
  value === undefined ? [] : value.split(",").map((item) => item.trim()).filter(Boolean);

const isAddress = (value: string): boolean => /^0x[0-9a-fA-F]{40}$/.test(value);

/** Every setting the relayer reads, in one place. Public chain values have safe defaults. */
export const ServiceConfig = {
  service: {
    environment: nodeEnv,
    port: parseNumber(process.env.PORT, 8000),
    routePrefix: process.env.ROUTE_PREFIX ?? "/v2",
    trustProxyCount: parseNumber(process.env.TRUST_PROXY_COUNT, 1),
  },
  logging: {
    level: process.env.LOG_LEVEL ?? (nodeEnv === "production" ? "info" : "debug"),
    format: process.env.LOG_FORMAT ?? (nodeEnv === "production" ? "combined" : "dev"),
  },
  cors: {
    // In development the local website (npm run dev in web/, port 5173) is allowed too,
    // under both names browsers use for this computer.
    allowedOrigins: [
      ...parseCsv(process.env.ALLOWED_URLS ?? "https://10-2-101.tapekit.org"),
      ...(nodeEnv === "development" ? ["http://localhost:5173", "http://127.0.0.1:5173"] : []),
    ],
  },
  rateLimit: {
    requestLimit: parseNumber(process.env.REQUEST_LIMIT, 30),
    requestDelayMinutes: parseNumber(process.env.REQUEST_DELAY_MIN, 10),
  },
  chain: {
    rpcUrl: process.env.RPC_URL ?? "https://rpc.xlayer.tech",
    chainId: parseNumber(process.env.CHAIN_ID, 196),
    launchpadAddress: process.env.LAUNCHPAD_ADDRESS ?? "0x4F30F16cAd309Ba59dCfF3971A8e43B9A2F8C16b",
    circuitId: parseNumber(process.env.CIRCUIT_ID, 10),
    siteBaseUrl: process.env.SITE_BASE_URL ?? "https://10-2-101.tapekit.org",
    siteRegistryAddress: process.env.SITE_REGISTRY_ADDRESS ?? "0xd6EFb7adCc9c83dC4924Ad56f6a8E4e969b9ADB6",
  },
  contact: {
    /** "Contact us" messages (TapeSend): at most this many per visitor IP per hour... */
    perIpPerHour: parseNumber(process.env.CONTACT_PER_IP_PER_HOUR, 3),
    /** ...and at most this many in total per UTC day, so spam cannot drain the relayer wallet. */
    dailyCap: parseNumber(process.env.CONTACT_DAILY_CAP, 50),
    /** Hub implementations we trust (comma-separated). Empty = the list in lib/contact/hub.ts. */
    hubImplementations: parseCsv(process.env.HUB_IMPLEMENTATIONS).map((a) => a.toLowerCase()),
  },
  relayer: {
    /** The wallet that sends launches and pays the gas. Never logged. Empty = sending is switched off. */
    privateKey: process.env.RELAYER_PRIVATE_KEY ?? "",
    /** A signed request must still be valid this long after it arrives, so the uploads can finish. */
    minDeadlineSeconds: parseNumber(process.env.MIN_DEADLINE_SECONDS, 600),
  },
};

export type ServiceConfigShape = typeof ServiceConfig;

/** Stops the service at start-up if a setting is missing or malformed. */
export const validateConfig = (config: ServiceConfigShape = ServiceConfig): void => {
  const problems: string[] = [];
  if (!Number.isInteger(config.service.port) || config.service.port <= 0) problems.push("PORT must be a positive number");
  if (!config.service.routePrefix.startsWith("/")) problems.push("ROUTE_PREFIX must start with /");
  if (!/^https?:\/\//.test(config.chain.rpcUrl)) problems.push("RPC_URL must be an http(s) URL");
  if (config.chain.chainId !== 196) problems.push("CHAIN_ID must be 196 (X Layer mainnet)");
  if (!isAddress(config.chain.launchpadAddress)) problems.push("LAUNCHPAD_ADDRESS must be a 0x address");
  if (!Number.isInteger(config.chain.circuitId) || config.chain.circuitId <= 0) problems.push("CIRCUIT_ID must be a positive number");
  if (!isAddress(config.chain.siteRegistryAddress)) problems.push("SITE_REGISTRY_ADDRESS must be a 0x address");
  if (!Number.isInteger(config.contact.perIpPerHour) || config.contact.perIpPerHour < 0) problems.push("CONTACT_PER_IP_PER_HOUR must be 0 or more");
  if (!Number.isInteger(config.contact.dailyCap) || config.contact.dailyCap < 0) problems.push("CONTACT_DAILY_CAP must be 0 or more");
  if (config.contact.hubImplementations.some((a) => !isAddress(a))) problems.push("HUB_IMPLEMENTATIONS must be 0x addresses separated by commas");
  if (config.relayer.privateKey !== "" && !/^0x[0-9a-fA-F]{64}$/.test(config.relayer.privateKey))
    problems.push("RELAYER_PRIVATE_KEY must be 0x followed by 64 hex characters (or left empty)");
  if (problems.length > 0) throw new Error(`invalid configuration: ${problems.join("; ")}`);
};

export default ServiceConfig;
