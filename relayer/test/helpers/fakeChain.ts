import { ChainReader, folderKey } from "../../src/lib/external/launchpad";

/** A stand-in for X Layer: answers the Launchpad reads from plain data. */
export const fakeChain = (state: {
  owners?: Record<string, `0x${string}`>;
  launchesToday?: number;
  updatesToday?: Record<string, number>;
  timestamp?: bigint;
  fail?: boolean;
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
