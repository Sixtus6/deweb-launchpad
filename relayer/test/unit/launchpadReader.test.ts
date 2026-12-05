import { describe, expect, it } from "vitest";
import { folderKey, LaunchpadReader } from "../../src/lib/external/launchpad";
import { fakeChain } from "../helpers/fakeChain";

const TESTER = "0xE91AB664De2C9109cBB4532864c84c0a15201077" as const;

describe("LaunchpadReader", () => {
  it("returns the owner of a taken folder", async () => {
    const reader = new LaunchpadReader(fakeChain({ owners: { hello: TESTER } }));
    expect(await reader.folderOwner("hello")).toBe(TESTER);
  });

  it("returns null for a free folder (the zero address)", async () => {
    const reader = new LaunchpadReader(fakeChain({}));
    expect(await reader.folderOwner("free-one")).toBeNull();
  });

  it("reads the fixed limits only once", async () => {
    const chain = fakeChain({});
    const reader = new LaunchpadReader(chain);
    expect(await reader.getLimits()).toEqual({ dailyLaunchCap: 10, dailyUpdateCap: 5, maxSiteBytes: 500000, domainVersion: "1", pro: null });
    await reader.getLimits();
    expect(chain.calls.filter((c) => c === "dailyLaunchCap")).toHaveLength(1);
  });

  it("judges Pro by the chain's clock: active, expired, never bought, and v1", async () => {
    const now = 1_796_350_000n;
    const a = "0x00000000000000000000000000000000000000aa";
    const b = "0x00000000000000000000000000000000000000bb";
    const v2 = new LaunchpadReader(fakeChain({ timestamp: now, v2: { proUntil: { [a]: now + 10n, [b]: now - 10n } } }));
    expect(await v2.account(a)).toEqual({ pro: true, proUntil: Number(now + 10n), maxSiteBytes: 1000000, dailyUpdateCap: 10 });
    expect(await v2.account(b)).toEqual({ pro: false, proUntil: Number(now - 10n), maxSiteBytes: 500000, dailyUpdateCap: 5 });
    expect((await v2.account("0x00000000000000000000000000000000000000cc")).pro).toBe(false);
    const v1 = new LaunchpadReader(fakeChain({}));
    expect(await v1.account(a)).toEqual({ pro: false, proUntil: 0, maxSiteBytes: 500000, dailyUpdateCap: 5 });
  });

  it("uses the contract's day: block time divided by 86,400", async () => {
    const reader = new LaunchpadReader(fakeChain({ timestamp: 86_400n * 20_791n + 5n }));
    expect(await reader.currentDay()).toBe(20_791n);
  });

  it("keys folders the way the contract does (keccak256 of the name)", () => {
    expect(folderKey("hello")).toBe("0x1c8aff950685c2ed4bc3174f3472287b56d9517b9c948127319a09a7a36deac8");
  });

  it("reads today's update count for one folder", async () => {
    const reader = new LaunchpadReader(fakeChain({ updatesToday: { hello: 3 } }));
    expect(await reader.updatesOn("hello", 0n)).toBe(3);
  });
});
