import { describe, expect, it } from "vitest";
import { requestDigest } from "../../src/lib/site/request";

describe("requestDigest", () => {
  it("matches the digest Launchpad.requestDigest returned on mainnet for the hello-two request", () => {
    const digest = requestDigest(
      {
        action: 0,
        user: "0xE91AB664De2C9109cBB4532864c84c0a15201077",
        folder: "hello-two",
        manifestRoot: "0x2130d7bd3446c2e55061d9d3b5cdf41839ec6570191e0f44b96c6337b4b46164",
        totalBytes: 698,
        nonce: 2n,
        deadline: 1796349420n,
      },
      196,
      "0x4F30F16cAd309Ba59dCfF3971A8e43B9A2F8C16b",
    );
    expect(digest).toBe("0xd858678e478c4deeb913a8d8cb523584b29587792f3942c0f4b9ef06bb0053d7");
  });
});

describe("recoverRequestSigner", () => {
  it("finds the account that signed, and only that account", async () => {
    const { privateKeyToAccount } = await import("viem/accounts");
    const { recoverRequestSigner, requestDomain, requestTypes } = await import("../../src/lib/site/request");
    const account = privateKeyToAccount(`0x${"ab".repeat(32)}`);
    const r = { action: 0, user: account.address, folder: "my-shop", manifestRoot: `0x${"11".repeat(32)}` as `0x${string}`, totalBytes: 100, nonce: 7n, deadline: 2_000_000_000n };
    const launchpad = "0x4F30F16cAd309Ba59dCfF3971A8e43B9A2F8C16b" as const;
    const signature = await account.signTypedData({ domain: requestDomain(196, launchpad), types: requestTypes, primaryType: "Request", message: r });
    expect(await recoverRequestSigner(r, 196, launchpad, signature)).toBe(account.address);
    expect(await recoverRequestSigner({ ...r, folder: "other" }, 196, launchpad, signature)).not.toBe(account.address);
  });
});
