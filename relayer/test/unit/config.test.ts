import { describe, expect, it } from "vitest";
import ServiceConfig, { validateConfig } from "../../src/constants/config";

const withChain = (chain: Partial<typeof ServiceConfig.chain>) => ({
  ...ServiceConfig,
  chain: { ...ServiceConfig.chain, ...chain },
});

describe("ServiceConfig", () => {
  it("defaults to our X Layer deployment", () => {
    expect(ServiceConfig.chain.chainId).toBe(196);
    expect(ServiceConfig.chain.launchpadAddress).toBe("0x8385eA7f8040636Df7A112365b95C38D1880e903");
    expect(ServiceConfig.chain.circuitId).toBe(10);
  });

  it("accepts the default configuration", () => {
    expect(() => validateConfig()).not.toThrow();
  });

  it("rejects another chain", () => {
    expect(() => validateConfig(withChain({ chainId: 1 }))).toThrow(/CHAIN_ID/);
  });

  it("rejects a malformed contract address", () => {
    expect(() => validateConfig(withChain({ launchpadAddress: "0x123" }))).toThrow(/LAUNCHPAD_ADDRESS/);
  });
});
