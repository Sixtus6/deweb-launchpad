// Talks to the relayer. The address is fixed at build time (RELAYER_URL).

declare const __RELAYER_URL__: string;
export const RELAYER_URL: string = __RELAYER_URL__;

export interface Limits {
  dailyLaunchCap: number;
  dailyUpdateCap: number;
  maxSiteBytes: number;
  /** The contract's EIP-712 version: what wallets sign for ("1" on v1, "2" on v2). */
  domainVersion?: string;
  /** Pro settings (Launchpad v2); null when the live contract has no Pro. */
  pro?: { priceWei: string; periodDays: number; maxSiteBytes: number; dailyUpdateCap: number } | null;
  launchesToday: number;
  launchesLeftToday: number;
  resetsAt: string;
}

export interface Status {
  chainId: number;
  launchpad: `0x${string}`;
  relayer: { sending: boolean };
}

const get = async <T>(path: string): Promise<T> => {
  let res: Response;
  try {
    res = await fetch(`${RELAYER_URL}${path}`, { cache: "no-store" }); // always the live answer, never a cached one
  } catch {
    // The browser gives no detail here: the service is down, or it refused this page's address.
    throw new Error(`cannot reach the Launchpad service at ${RELAYER_URL} (from ${location.origin})`);
  }
  const body = await res.json().catch(() => null);
  if (!body?.success) throw new Error(body?.data?.errors ?? `the relayer answered ${res.status}`);
  return body.data as T;
};

export const getStatus = () => get<Status>("/status");
export const getLimits = () => get<Limits>("/limits");
/** A wallet's plan right now. */
export interface Plan {
  pro: boolean;
  proUntil: number;
  maxSiteBytes: number;
  dailyUpdateCap: number;
}
export const getOwner = (address: string) => get<{ folder: string | null; url: string | null; plan?: Plan }>(`/owner/${address}`);
export const getSite = (folder: string) => get<{ taken: boolean; owner: string | null; url: string | null }>(`/site/${folder}`);

export interface LaunchBody {
  request: { action: number; user: string; folder: string; manifestRoot: string; totalBytes: number; nonce: string; deadline: string };
  signature: string;
  files: { path: string; data: string }[];
}

export interface LaunchResult {
  ok: boolean;
  status: number;
  data: any; // the relayer's data: { url, verified, transactions, warnings } or { message, errors }
}

/** Sends a signed launch. Never throws for a refusal: the caller shows the relayer's reason. */
export const postLaunch = async (body: LaunchBody): Promise<LaunchResult> => {
  let res: Response;
  try {
    res = await fetch(`${RELAYER_URL}/launch`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new Error(`cannot reach the Launchpad service at ${RELAYER_URL} (from ${location.origin})`);
  }
  const json = await res.json().catch(() => null);
  return { ok: !!json?.success, status: res.status, data: json?.data ?? null };
};

/** The inbox's public key and addresses (GET /contact/key). */
export interface ContactSetup {
  chainId: number;
  hub: `0x${string}`;
  hubImplementationOk: boolean;
  processor: `0x${string}`;
  cpuIndex: number;
  inbox: { circuitId: number; container: `0x${string}`; endpoint: `0x${string}`; holder: `0x${string}`; opened: boolean; usable: boolean; key: `0x${string}` | null; keyIndex: number; version: number };
  mailroom: { circuitId: number; container: `0x${string}`; endpoint: `0x${string}`; ready: boolean };
  messagesLeftToday: number;
  canSend: boolean;
  problems: string[];
}

export interface InboxPage {
  endpoint: `0x${string}`;
  mailroomEndpoint: `0x${string}`;
  count: number;
  start: number;
  items: { index: number; from: `0x${string}`; blockNumber: number; timestamp: number; ref: `0x${string}`; payload: `0x${string}` | null; verified: boolean }[];
}

export const getContactSetup = () => get<ContactSetup>("/contact/key");
export const getInbox = (start: number, limit: number) => get<InboxPage>(`/contact/inbox?start=${start}&limit=${limit}`);

/** Sends a sealed message. Never throws for a refusal: the caller shows the relayer's reason. */
export const postContact = async (payload: string): Promise<LaunchResult> => {
  let res: Response;
  try {
    res = await fetch(`${RELAYER_URL}/contact`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ payload }) });
  } catch {
    throw new Error(`cannot reach the Launchpad service at ${RELAYER_URL} (from ${location.origin})`);
  }
  const json = await res.json().catch(() => null);
  return { ok: !!json?.success, status: res.status, data: json?.data ?? null };
};
