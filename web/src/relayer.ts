// Talks to the relayer. The address is fixed at build time (RELAYER_URL).

declare const __RELAYER_URL__: string;
export const RELAYER_URL: string = __RELAYER_URL__;

export interface Limits {
  dailyLaunchCap: number;
  dailyUpdateCap: number;
  maxSiteBytes: number;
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
    res = await fetch(`${RELAYER_URL}${path}`);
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
export const getOwner = (address: string) => get<{ folder: string | null; url: string | null }>(`/owner/${address}`);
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
