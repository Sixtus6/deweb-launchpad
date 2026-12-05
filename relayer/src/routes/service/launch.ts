import { Request, Response } from "express";
import { bytesToHex, sha256 } from "viem";
import Echo from "../../helpers/@response";
import { logger } from "../../helpers/@logger";
import { chainQueue as queue } from "../../helpers/@queue";
import ServiceConfig from "../../constants/config";
import { REASONS } from "../../constants";
import { getLaunchpadReader } from "../../lib/external/launchpad";
import { ChainWriter, getChainWriter, LaunchRequest } from "../../lib/external/launchpadWriter";
import { checkSite, SiteFile } from "../../lib/site/checkSite";
import { buildManifest } from "../../lib/site/manifest";

type Hex = `0x${string}`;
const CHUNK = 24_000;
const MAX_WAITING = 5;

/**
 * POST /launch: the user's signed launch (or update) goes on chain, paid by the relayer wallet.
 * Order: check files -> match what was signed -> ask circuit #10 -> submit -> upload -> finish -> read back.
 * Nothing is sent unless the files pass and circuit #10 says YES.
 */
export default class Launch {
  constructor(private req: Request, private res: Response) {}

  async execute() {
    const writer = getChainWriter();
    if (!writer) return this.res.status(503).json({ code: 503, data: { message: "sending is switched off", errors: "no relayer wallet is configured" }, success: false });
    if (queue.length >= MAX_WAITING) return this.res.status(503).json({ code: 503, data: { message: "busy", errors: "too many launches in progress, try again in a minute" }, success: false });
    return queue.run(() => this.launch(writer));
  }

  private async launch(writer: ChainWriter) {
    const body = this.req.body;
    const r: LaunchRequest = {
      action: body.request.action,
      user: body.request.user,
      folder: body.request.folder,
      manifestRoot: body.request.manifestRoot,
      totalBytes: body.request.totalBytes,
      nonce: BigInt(body.request.nonce),
      deadline: BigInt(body.request.deadline),
    };
    const signature = body.signature as Hex;
    const done: Record<string, unknown> = {};

    try {
      // 1. the files themselves
      const files: SiteFile[] = body.files.map((f: { path: string; data: string }) => ({ path: f.path, bytes: new Uint8Array(Buffer.from(f.data, "base64")) }));
      const { maxSiteBytes } = await getLaunchpadReader().account(r.user); // 500 KB, or more on Pro
      const check = checkSite(files, maxSiteBytes);
      if (!check.ok) return Echo.Error(this.res, { stage: "check", errors: check.errors, warnings: check.warnings });

      // 2. they must be exactly what the user signed
      const manifest = buildManifest(check.files);
      if (manifest.root.toLowerCase() !== r.manifestRoot.toLowerCase() || manifest.totalBytes !== r.totalBytes)
        return Echo.Error(this.res, { stage: "manifest", errors: "these files are not the ones you signed for" });
      const nowSeconds = BigInt(Math.floor(Date.now() / 1000));
      if (r.deadline < nowSeconds + BigInt(ServiceConfig.relayer.minDeadlineSeconds))
        return Echo.Error(this.res, { stage: "deadline", errors: "your signature expires too soon: sign again" });

      // 3. circuit #10 decides; on NO nothing is sent
      const decision = await writer.preview(r, signature);
      if (!decision.allow)
        return Echo.Error(this.res, { stage: "circuit", reasonCode: decision.reason, reason: REASONS[decision.reason] ?? "unknown reason" });

      // 4. submit opens the upload session (the contract asks circuit #10 again)
      done.submit = await writer.submit(r, signature);
      const session = await writer.session(r.folder);
      if (session.owner.toLowerCase() !== r.user.toLowerCase() || session.root.toLowerCase() !== r.manifestRoot.toLowerCase())
        return Echo.Error(this.res, { stage: "circuit", errors: "the circuit's answer changed before the launch went through: try again", transactions: done });

      // 5. upload: the first chunk with writeFile, the rest with appendChunk
      const fileTxs: Record<string, Hex[]> = {};
      done.files = fileTxs;
      for (const f of files) {
        const meta = check.files.find((c) => c.path === f.path)!;
        const txs: Hex[] = [];
        txs.push(await writer.writeFile(r.folder, { path: meta.path, contentType: meta.contentType, sha256Hash: meta.sha256, size: meta.size }, manifest.proofs[meta.path], bytesToHex(f.bytes.subarray(0, CHUNK))));
        for (let off = CHUNK, i = 1; off < f.bytes.length; off += CHUNK, i++) {
          txs.push(await writer.appendChunk(r.folder, meta.path, i, bytesToHex(f.bytes.subarray(off, off + CHUNK))));
        }
        fileTxs[meta.path] = txs;
      }

      // 6. finish closes the session
      done.finish = await writer.finish(r.folder);

      // 7. read every file back and compare fingerprints
      for (const meta of check.files) {
        const stored = await writer.readFile(`${r.folder}/${meta.path}`);
        if (sha256(stored) !== meta.sha256) throw new Error(`read-back of ${meta.path} does not match`);
      }

      logger.info("site published", { folder: r.folder, user: r.user, action: r.action, files: files.length, bytes: r.totalBytes });
      return Echo.Passed(this.res, {
        message: r.action === 0 ? "your site is live" : "your site is updated",
        folder: r.folder,
        url: `${ServiceConfig.chain.siteBaseUrl}/${r.folder}/`,
        verified: true,
        warnings: check.warnings,
        transactions: done,
      });
    } catch (error) {
      logger.error("launch failed", { error, folder: r.folder, user: r.user, transactions: done });
      return this.res.status(500).json({
        code: 500,
        data: { message: "the launch stopped part-way", errors: "try again; your signature stays valid until its deadline", transactions: done },
        success: false,
      });
    }
  }
}

