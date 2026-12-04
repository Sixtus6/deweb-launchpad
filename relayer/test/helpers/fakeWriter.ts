import { hexToBytes, bytesToHex } from "viem";
import { ChainWriter, FileMeta, LaunchRequest } from "../../src/lib/external/launchpadWriter";
import { leafOf, verifyProof } from "../../src/lib/site/manifest";

type Hex = `0x${string}`;
const ZERO = "0x0000000000000000000000000000000000000000" as Hex;
const ZERO32 = `0x${"0".repeat(64)}` as Hex;

/** A stand-in Launchpad: the same rules the contract enforces, in memory. Records every send. */
export const fakeWriter = (opts: { owners?: Record<string, Hex>; corruptReadBack?: boolean; sendDelayMs?: number } = {}) => {
  const owners: Record<string, Hex> = { ...(opts.owners ?? {}) };
  const sessions: Record<string, { owner: Hex; root: Hex }> = {};
  const stored: Record<string, Uint8Array> = {};
  const sends: string[] = [];
  const messages: { to: Hex; payload: Hex }[] = [];
  let n = 0;
  const tx = async (label: string): Promise<Hex> => {
    if (opts.sendDelayMs) await new Promise((r) => setTimeout(r, opts.sendDelayMs));
    sends.push(label);
    return `0x${(++n).toString(16).padStart(64, "0")}` as Hex;
  };
  const decide = (r: LaunchRequest) => {
    const has = Object.values(owners).some((o) => o.toLowerCase() === r.user.toLowerCase());
    const owner = owners[r.folder];
    if (r.action === 0) return has ? 2 : owner ? 3 : 0;
    return owner?.toLowerCase() === r.user.toLowerCase() ? 0 : 5;
  };

  const writer: ChainWriter & { sends: string[]; stored: typeof stored; messages: typeof messages } = {
    sender: "0x2ff3a4b08c4ccfa0a26933cfee30c0b12ac49b22",
    sends,
    stored,
    messages,
    async preview(r) {
      const reason = decide(r);
      return { allow: reason === 0, reason };
    },
    async submit(r) {
      const reason = decide(r);
      const h = await tx(`submit:${r.folder}`);
      if (reason === 0) {
        if (r.action === 0) owners[r.folder] = r.user;
        sessions[r.folder] = { owner: r.user, root: r.manifestRoot };
      }
      return h;
    },
    async writeFile(folder, meta: FileMeta, proof, data) {
      const s = sessions[folder];
      if (!s) throw new Error("NoSession");
      const leaf = leafOf({ path: meta.path, contentType: meta.contentType, sha256: meta.sha256Hash, size: meta.size });
      if (!verifyProof(proof, s.root, leaf)) throw new Error("NotInManifest");
      stored[`${folder}/${meta.path}`] = hexToBytes(data);
      return tx(`writeFile:${folder}/${meta.path}`);
    },
    async appendChunk(folder, path, index, data) {
      if (!sessions[folder]) throw new Error("NoSession");
      const key = `${folder}/${path}`;
      const prev = stored[key];
      if (!prev || index !== Math.ceil(prev.length / 24_000)) throw new Error("bad index");
      const next = new Uint8Array(prev.length + (data.length - 2) / 2);
      next.set(prev);
      next.set(hexToBytes(data), prev.length);
      stored[key] = next;
      return tx(`appendChunk:${key}:${index}`);
    },
    async finish(folder) {
      delete sessions[folder];
      return tx(`finish:${folder}`);
    },
    async session(folder) {
      return sessions[folder] ?? { owner: ZERO, root: ZERO32 };
    },
    async balance() {
      return 10_000_000_000_000_000n; // 0.01 OKB
    },
    async sendMessage(to, payload) {
      messages.push({ to, payload });
      const hash = await tx(`send:${to}`);
      return { hash, inboxIndex: messages.length - 1 };
    },
    async readFile(fullPath) {
      const b = stored[fullPath] ?? new Uint8Array();
      if (opts.corruptReadBack && b.length) return bytesToHex(new Uint8Array([...b.subarray(0, -1), b[b.length - 1] ^ 1]));
      return bytesToHex(b);
    },
  };
  return writer;
};
