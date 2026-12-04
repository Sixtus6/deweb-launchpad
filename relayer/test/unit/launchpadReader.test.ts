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
    expect(await reader.getLimits()).toEqual({ dailyLaunchCap: 10, dailyUpdateCap: 5, maxSiteBytes: 500000 });
    await reader.getLimits();
    expect(chain.calls.filter((c) => c === "dailyLaunchCap")).toHaveLength(1);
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
