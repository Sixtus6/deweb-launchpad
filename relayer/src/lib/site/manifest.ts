import { concat, encodeAbiParameters, keccak256 } from "viem";
import { CheckedFile } from "./checkSite";

type Hex = `0x${string}`;

/**
 * One file's leaf, exactly as Launchpad.writeFile computes it:
 * keccak256(bytes.concat(keccak256(abi.encode(path, contentType, sha256Hash, size)))).
 */
export const leafOf = (f: Pick<CheckedFile, "path" | "contentType" | "sha256" | "size">): Hex =>
  keccak256(
    keccak256(
      encodeAbiParameters(
        [{ type: "string" }, { type: "string" }, { type: "bytes32" }, { type: "uint32" }],
        [f.path, f.contentType, f.sha256, f.size],
      ),
    ),
  );

/** Hash of a sorted pair, as OpenZeppelin's MerkleProof (commutativeKeccak256) expects. */
export const hashPair = (a: Hex, b: Hex): Hex => (BigInt(a) < BigInt(b) ? keccak256(concat([a, b])) : keccak256(concat([b, a])));

export interface Manifest {
  root: Hex; // what the user signs as manifestRoot
  totalBytes: number;
  proofs: Record<string, Hex[]>; // path -> proof the relayer sends with writeFile
}

/** Builds the Merkle root over every file and a proof for each one. An odd node moves up unchanged. */
export const buildManifest = (files: CheckedFile[]): Manifest => {
  if (files.length === 0) throw new Error("no files");
  const leaves = files.map((f) => ({ path: f.path, hash: leafOf(f) })).sort((x, y) => (BigInt(x.hash) < BigInt(y.hash) ? -1 : 1));
  const proofs: Record<string, Hex[]> = Object.fromEntries(leaves.map((l) => [l.path, [] as Hex[]]));
  let level = leaves.map((l) => ({ hash: l.hash, paths: [l.path] }));
  while (level.length > 1) {
    const next: typeof level = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i];
      const right = level[i + 1];
      if (!right) {
        next.push(left);
        continue;
      }
      for (const p of left.paths) proofs[p].push(right.hash);
      for (const p of right.paths) proofs[p].push(left.hash);
      next.push({ hash: hashPair(left.hash, right.hash), paths: [...left.paths, ...right.paths] });
    }
    level = next;
  }
  return { root: level[0].hash, totalBytes: files.reduce((n, f) => n + f.size, 0), proofs };
};

/** Same check as OpenZeppelin MerkleProof.verify, for tests and for the relayer's own sanity check. */
export const verifyProof = (proof: Hex[], root: Hex, leaf: Hex): boolean =>
  proof.reduce((acc, p) => hashPair(acc, p), leaf).toLowerCase() === root.toLowerCase();
