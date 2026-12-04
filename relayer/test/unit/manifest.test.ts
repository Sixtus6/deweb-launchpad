import { describe, expect, it } from "vitest";
import { buildManifest, leafOf, verifyProof } from "../../src/lib/site/manifest";
import { CheckedFile } from "../../src/lib/site/checkSite";

const f = (path: string, n: number): CheckedFile => ({
  path,
  contentType: "text/html; charset=utf-8",
  size: n,
  sha256: `0x${n.toString(16).padStart(64, "0")}`,
});

describe("manifest", () => {
  it("matches the manifestRoot the Launchpad contract received on mainnet for hello/", () => {
    const leaf = leafOf({
      path: "index.html",
      contentType: "text/html; charset=utf-8",
      sha256: "0x3914a4af13c6dc1bc421477e2fd35a5d5f5a066ae4db8b753b7dbaff41472bd3",
      size: 698,
    });
    expect(leaf).toBe("0x2130d7bd3446c2e55061d9d3b5cdf41839ec6570191e0f44b96c6337b4b46164");
    const m = buildManifest([{ path: "index.html", contentType: "text/html; charset=utf-8", size: 698, sha256: "0x3914a4af13c6dc1bc421477e2fd35a5d5f5a066ae4db8b753b7dbaff41472bd3" }]);
    expect(m.root).toBe(leaf); // one file: the root is its leaf, the proof is empty
    expect(m.proofs["index.html"]).toEqual([]);
  });

  it("gives every file a proof that verifies, for 1 to 9 files", () => {
    for (let n = 1; n <= 9; n++) {
      const files = Array.from({ length: n }, (_, i) => f(`page${i}.html`, i + 1));
      const m = buildManifest(files);
      for (const file of files) expect(verifyProof(m.proofs[file.path], m.root, leafOf(file)), `${n}:${file.path}`).toBe(true);
    }
  });

  it("rejects a file that is not in the manifest", () => {
    const m = buildManifest([f("index.html", 1), f("about.html", 2)]);
    expect(verifyProof(m.proofs["index.html"], m.root, leafOf(f("evil.html", 3)))).toBe(false);
  });

  it("does not depend on the order files are given in", () => {
    const a = buildManifest([f("index.html", 1), f("b.html", 2), f("c.html", 3)]);
    const b = buildManifest([f("c.html", 3), f("index.html", 1), f("b.html", 2)]);
    expect(a.root).toBe(b.root);
  });
});
