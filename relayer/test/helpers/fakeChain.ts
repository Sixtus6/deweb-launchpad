import { ChainReader, folderKey } from "../../src/lib/external/launchpad";

/** A stand-in for X Layer: answers the Launchpad reads from plain data. */
export const fakeChain = (state: {
  owners?: Record<string, `0x${string}`>;
  launchesToday?: number;
  updatesToday?: Record<string, number>;
  timestamp?: bigint;
  fail?: boolean;
  /** Launchpad v2 with Pro (default: v1, which has no Pro functions). */
  v2?: { proUntil?: Record<string, bigint> };
}): ChainReader & { calls: string[] } => {
  const calls: string[] = [];
  const timestamp = state.timestamp ?? 1_796_350_000n; // 2026-12-04
  return {
    calls,
    async getBlock() {
      if (state.fail) throw new Error("rpc down");
      return { timestamp };
    },
    async readContract({ functionName, args }) {
      calls.push(functionName);
      if (state.fail) throw new Error("rpc down");
      switch (functionName) {
        case "ownerOfFolder":
          return state.owners?.[args?.[0] as string] ?? "0x0000000000000000000000000000000000000000";
        case "siteOf": {
          const user = String(args?.[0]).toLowerCase();
          return Object.entries(state.owners ?? {}).find(([, o]) => o.toLowerCase() === user)?.[0] ?? "";
        }
        case "dailyLaunchCap":
          return 10;
        case "dailyUpdateCap":
          return 5;
        case "maxSiteBytes":
          return 500000;
        case "eip712Domain":
          return ["0x0f", "DeWEB Launchpad", state.v2 ? "2" : "1", 196n, "0x4F30F16cAd309Ba59dCfF3971A8e43B9A2F8C16b", `0x${"0".repeat(64)}`, []];
        case "proPrice":
          if (!state.v2) throw new Error("execution reverted"); // v1 has no such function
          return 50_000_000_000_000_000n;
        case "proMaxSiteBytes":
          if (!state.v2) throw new Error("execution reverted");
          return 1_000_000;
        case "proDailyUpdateCap":
          if (!state.v2) throw new Error("execution reverted");
          return 10;
        case "proUntil": {
          if (!state.v2) throw new Error("execution reverted");
          const user = String(args?.[0]).toLowerCase();
          return Object.entries(state.v2.proUntil ?? {}).find(([u]) => u.toLowerCase() === user)?.[1] ?? 0n;
        }
        case "launchesOn":
          return args?.[0] === timestamp / 86_400n ? state.launchesToday ?? 0 : 0;
        case "updatesOn": {
          const key = args?.[0];
          const entry = Object.entries(state.updatesToday ?? {}).find(([f]) => folderKey(f) === key);
          return entry ? entry[1] : 0;
        }
        default:
          throw new Error(`unexpected read ${functionName}`);
      }
    },
  };
};
