/**
 * Launch (or update) a folder of web pages through the relayer, from Terminal.
 * It does what the Launchpad website will do in the browser:
 *   check the files -> build the manifest -> the user signs (free) -> POST /v2/launch.
 *
 * npx tsx scripts/launch-folder.ts --dir <folder of pages> --folder <name> --user <address> --sign-with <foundry account>
 * Options: --relayer http://localhost:8000/v2 (default)   --action 0|1 (default: 1 if the user owns the folder, else 0)
 * Signing uses `cast wallet sign`, so the user's key stays in Foundry's keystore; this script never sees it.
 */
import { spawnSync } from "child_process";
import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative, sep } from "path";
import { checkSite, SiteFile } from "../src/lib/site/checkSite";
import { buildManifest } from "../src/lib/site/manifest";
import { recoverRequestSigner, requestDigest, SignableRequest } from "../src/lib/site/request";

type Hex = `0x${string}`;

const arg = (name: string, fallback?: string): string => {
  const i = process.argv.indexOf(`--${name}`);
  const v = i >= 0 ? process.argv[i + 1] : fallback;
  if (v === undefined) {
    console.error(`missing --${name}`);
    process.exit(2);
  }
  return v;
};

const stop = (message: string): never => {
  console.error(`\nSTOPPED: ${message}`);
  process.exit(1);
};

/** Every file under dir, with paths relative to it; skips anything whose name starts with a dot. */
const readTree = (dir: string): SiteFile[] => {
  const out: SiteFile[] = [];
  const walk = (d: string) => {
    for (const name of readdirSync(d).sort()) {
      if (name.startsWith(".")) continue;
      const full = join(d, name);
      if (statSync(full).isDirectory()) walk(full);
      else out.push({ path: relative(dir, full).split(sep).join("/"), bytes: new Uint8Array(readFileSync(full)) });
    }
  };
  walk(dir);
  return out;
};

const getJson = async (url: string) => {
  const res = await fetch(url);
  const body = await res.json();
  if (!body.success) stop(`${url} answered ${JSON.stringify(body.data)}`);
  return body.data;
};

async function main() {
  const dir = arg("dir");
  const folder = arg("folder");
  const user = arg("user") as Hex;
  const account = arg("sign-with");
  const relayer = arg("relayer", "http://localhost:8000/v2").replace(/\/$/, "");

  // 1. what the relayer serves, and its limits
  const status = await getJson(`${relayer}/status`);
  const limits = await getJson(`${relayer}/limits`);
  const site = await getJson(`${relayer}/site/${folder}`);
  if (!status.relayer?.sending) stop("the relayer has sending switched off (no RELAYER_PRIVATE_KEY)");
  const ownsIt = site.owner?.toLowerCase() === user.toLowerCase();
  const action = Number(arg("action", ownsIt ? "1" : "0"));
  console.log(`relayer:  ${relayer}  (wallet ${status.relayer.address}, ${status.relayer.balanceOkb} OKB)`);
  console.log(`site:     ${folder}/  ${action === 1 ? "UPDATE" : "LAUNCH"}  for ${user}`);

  // 2. check the files
  const files = readTree(dir);
  const owner = await getJson(`${relayer}/owner/${user}`); // this wallet's own limit (Pro: bigger)
  const check = checkSite(files, owner.plan?.maxSiteBytes ?? limits.maxSiteBytes);
  for (const w of check.warnings) console.log(`warning:  ${w.path}: ${w.problem}`);
  if (!check.ok) stop(check.errors.map((e) => `${e.path}: ${e.problem}`).join("\n         "));
  console.log(`files:    ${check.files.length} file(s), ${check.totalBytes} bytes, all checks passed`);

  // 3. what the user signs
  const manifest = buildManifest(check.files);
  const r: SignableRequest = {
    action,
    user,
    folder,
    manifestRoot: manifest.root,
    totalBytes: manifest.totalBytes,
    nonce: BigInt(Date.now()),
    deadline: BigInt(Math.floor(Date.now() / 1000) + 3600),
  };
  const digest = requestDigest(r, status.chainId, status.launchpad, limits.domainVersion ?? "1");
  console.log(`digest:   ${digest}`);
  console.log(`signing with Foundry account "${account}" (it asks for that account's password)...`);

  // 4. the user signs, with Foundry; this script never sees the key
  const signed = spawnSync("cast", ["wallet", "sign", "--no-hash", "--account", account, digest], { stdio: ["inherit", "pipe", "inherit"], encoding: "utf8" });
  const signature = signed.stdout.trim().split(/\s+/).pop() as Hex;
  if (signed.status !== 0 || !/^0x[0-9a-fA-F]{130}$/.test(signature)) stop("signing failed");
  const signer = await recoverRequestSigner(r, status.chainId, status.launchpad, signature, limits.domainVersion ?? "1");
  if (signer.toLowerCase() !== user.toLowerCase()) stop(`that account is ${signer}, not ${user}`);

  // 5. hand it to the relayer, which pays the gas
  console.log("sending to the relayer (this takes a few seconds per file)...");
  const res = await fetch(`${relayer}/launch`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      request: { ...r, nonce: r.nonce.toString(), deadline: r.deadline.toString() },
      signature,
      files: files.map((f) => ({ path: f.path, data: Buffer.from(f.bytes).toString("base64") })),
    }),
  });
  const reply = await res.json();
  console.log(`\nrelayer answered ${res.status}:`);
  console.log(JSON.stringify(reply.data, null, 2));
  if (!reply.success) process.exit(1);
  console.log(`\nOPEN: ${reply.data.url}`);
}

main().catch((e) => stop(e instanceof Error ? e.message : String(e)));
