import { describe, expect, it } from "vitest";
import { retryWhileLagging } from "../../src/lib/external/launchpadWriter";

describe("retryWhileLagging (an RPC node one block behind)", () => {
  it("succeeds once the node has caught up", async () => {
    let calls = 0;
    const result = await retryWhileLagging(async () => {
      calls++;
      if (calls < 3) throw new Error('The contract function "appendChunk" reverted: BadIndex()');
      return "0xhash";
    }, [1, 1, 1]);
    expect(result).toBe("0xhash");
    expect(calls).toBe(3);
  });

  it("gives up after the last wait and throws the last error", async () => {
    let calls = 0;
    await expect(
      retryWhileLagging(async () => {
        calls++;
        throw new Error(`still reverting ${calls}`);
      }, [1, 1]),
    ).rejects.toThrow("still reverting 3");
    expect(calls).toBe(3);
  });

  it("does not retry when the first try works", async () => {
    let calls = 0;
    await retryWhileLagging(async () => ++calls, [1]);
    expect(calls).toBe(1);
  });
});
