// DeWEB Launchpad website: connect a wallet, pick a folder, name the room, sign, launch.
// User-supplied text (file and folder names) is only ever written with textContent, never as HTML.
import { checkSite, SiteCheck, SiteFile } from "../../relayer/src/lib/site/checkSite";
import { buildManifest } from "../../relayer/src/lib/site/manifest";
import { isValidFolder } from "../../relayer/src/lib/site/names";
import { encodeBuyPro, recoverRequestSigner, requestDomain, requestTypes, SignableRequest } from "../../relayer/src/lib/site/request";
import { fromDrop, fromPicker } from "./folder";
import { startPreview } from "./preview";
import { getLimits, getOwner, getSite, getStatus, Limits, Plan, postLaunch, RELAYER_URL, Status } from "./relayer";
import { connect, disconnect, ensureXLayer, findWallet, short } from "./wallet";

type Hex = `0x${string}`;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const state: {
  status: Status | null;
  busy: boolean;
  limits: Limits | null;
  address: Hex | null;
  ownedFolder: string | null; // the wallet's existing site, if any (then this is an update)
  plan: Plan | null; // the wallet's plan (Free or Pro) and its limits
  files: SiteFile[];
  check: SiteCheck | null;
  name: string;
  nameOk: boolean;
} = { status: null, busy: false, limits: null, address: null, ownedFolder: null, plan: null, files: [], check: null, name: "", nameOk: false };

/** The largest site this wallet may publish: 500 KB, or more on Pro. */
const maxBytes = () => state.plan?.maxSiteBytes ?? state.limits?.maxSiteBytes ?? 500_000;
const domainVersion = () => state.limits?.domainVersion ?? "1";

const setStatus = (id: string, text: string, tone: "" | "ok" | "bad" = "") => {
  const el = $(id);
  el.textContent = text;
  el.className = `status${tone ? ` ${tone}` : ""}`;
};

// 1 KB = 1,000 bytes, matching "500 KB" (500,000 bytes) everywhere else.
const kb = (bytes: number) =>
  bytes < 1000 ? `${bytes} bytes` : bytes >= 1_000_000 ? `${+(bytes / 1_000_000).toFixed(2)} MB` : `${(bytes / 1000).toFixed(bytes < 10_000 ? 1 : 0)} KB`;

/** Updates the ticks and the launch button; with keepMessage, leaves the message under the button alone. */
const refreshReady = (keepMessage = false) => {
  const walletOk = state.address !== null;
  const filesOk = state.check?.ok === true;
  $("step-wallet").classList.toggle("done", walletOk);
  $("step-files").classList.toggle("done", filesOk);
  $("step-name").classList.toggle("done", state.nameOk);
  const button = $<HTMLButtonElement>("launch");
  button.textContent = state.ownedFolder ? "Sign and update my site" : "Sign and launch";
  $<HTMLButtonElement>("disconnect").disabled = state.busy;
  if (state.busy) return;
  const sending = state.status?.relayer.sending === true;
  const missing = [!walletOk && "connect a wallet", !filesOk && "choose a folder that passes the checks", !state.nameOk && "pick a room name"].filter(Boolean);
  button.disabled = missing.length > 0 || !sending;
  if (keepMessage) return;
  if (!state.status) return setStatus("launch-status", `Cannot reach the Launchpad service at ${RELAYER_URL}.`, "bad");
  if (!sending) return setStatus("launch-status", "Launching is paused right now. You can still prepare your site.", "bad");
  setStatus("launch-status", missing.length ? `Still to do: ${missing.join(", ")}.` : "Ready.", missing.length ? "" : "ok");
};

// ---------------------------------------------------------------- step 1: wallet
const onConnect = async () => {
  const wallet = findWallet();
  if (!wallet) return setStatus("wallet-status", "No wallet found. Install OKX Wallet or MetaMask, then reload this page.", "bad");
  try {
    setStatus("wallet-status", "Waiting for your wallet…");
    const address = await connect(wallet);
    await ensureXLayer(wallet);
    const owned = await getOwner(address);
    state.address = address; // only once the room details are in: step 1 ticks after this
    state.ownedFolder = owned.folder;
    setPlan(owned.plan ?? null);
    void showTreasury();
    $("connect").textContent = "Connected";
    $("disconnect").hidden = false;
    if (owned.folder) {
      setStatus("wallet-status", `${short(address)} owns ${owned.folder}/. Uploading a folder will update it at the same link.`, "ok");
      setName(owned.folder, true);
    } else {
      setStatus("wallet-status", `${short(address)} has no site yet: you get one free room.`, "ok");
      setName($<HTMLInputElement>("name").value, false);
    }
  } catch (error: any) {
    state.address = null;
    setStatus("wallet-status", error?.code === 4001 ? "You declined in your wallet. Try again when ready." : `Could not connect: ${error?.message ?? error}`, "bad");
  }
  refreshReady();
};

/** The page forgets the account. Files the user already chose stay, so they can connect another wallet. */
const forgetWallet = (message: string) => {
  const wasOwned = state.ownedFolder;
  state.address = null;
  state.ownedFolder = null;
  setPlan(null);
  $("treasury").hidden = true;
  $("connect").textContent = "Connect wallet";
  $("disconnect").hidden = true;
  setStatus("wallet-status", message);
  setName(wasOwned ? "" : $<HTMLInputElement>("name").value, false); // a name filled in from the old wallet goes
  $("result").hidden = true;
  refreshReady();
};

const onDisconnect = async () => {
  if (state.busy) return; // never in the middle of a launch
  const wallet = findWallet();
  if (wallet) await disconnect(wallet);
  forgetWallet("Disconnected.");
};

// ---------------------------------------------------------------- plan: Free or Pro (Launchpad v2)
const okb = (wei: string) => {
  const s = (Number(BigInt(wei)) / 1e18).toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
  return `${s} OKB`;
};

/** Shows the wallet's plan and the upgrade offer; re-checks chosen files against the new size limit. */
const setPlan = (plan: Plan | null) => {
  state.plan = plan;
  $("max-size").textContent = kb(maxBytes());
  if (state.files.length) onFiles(state.files);
  const pro = state.limits?.pro;
  const box = $("pro");
  box.hidden = !pro || !state.address || !plan;
  if (box.hidden || !pro || !plan) return;
  const until = new Date(plan.proUntil * 1000).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
  $("plan-name").textContent = plan.pro ? "Pro" : "Free";
  $("plan-text").textContent = plan.pro
    ? `Until ${until}: sites up to ${kb(plan.maxSiteBytes)}, ${plan.dailyUpdateCap} updates a day.`
    : `Sites up to ${kb(plan.maxSiteBytes)}, ${plan.dailyUpdateCap} updates a day. Pro: ${kb(pro.maxSiteBytes)} and ${pro.dailyUpdateCap} updates a day.`;
  $("upgrade").textContent = plan.pro ? `Add ${pro.periodDays} days for ${okb(pro.priceWei)}` : `Upgrade to Pro: ${okb(pro.priceWei)} for ${pro.periodDays} days`;
  box.classList.toggle("is-pro", plan.pro);
};

/** Pays for 30 days of Pro from the connected wallet (this one costs OKB; launching stays free). */
const onUpgrade = async () => {
  const wallet = findWallet();
  const pro = state.limits?.pro;
  if (!wallet || !pro || !state.address || !state.status || state.busy) return;
  const button = $<HTMLButtonElement>("upgrade");
  button.disabled = true;
  const before = state.plan?.proUntil ?? 0;
  try {
    await ensureXLayer(wallet);
    setStatus("upgrade-status", `Confirm the payment of ${okb(pro.priceWei)} in your wallet…`);
    const hash = (await wallet.request({
      method: "eth_sendTransaction",
      params: [{ from: state.address, to: state.status.launchpad, value: `0x${BigInt(pro.priceWei).toString(16)}`, data: encodeBuyPro(state.address, 1) }],
    })) as Hex;
    setStatus("upgrade-status", "Payment sent. Waiting for X Layer…");
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      const owned = await getOwner(state.address);
      if (owned.plan && owned.plan.proUntil > before) {
        setPlan(owned.plan);
        const link = document.createElement("a");
        link.href = EXPLORER_TX + hash;
        link.target = "_blank";
        link.rel = "noopener";
        link.textContent = "See the payment";
        const el = $("upgrade-status");
        el.className = "status ok";
        el.replaceChildren("You are on Pro. ", link);
        refreshReady();
        return;
      }
    }
    setStatus("upgrade-status", `Not confirmed yet. Check ${EXPLORER_TX}${hash} and reload.`, "bad");
  } catch (error: any) {
    const text = String(error?.message ?? error);
    setStatus(
      "upgrade-status",
      error?.code === 4001 ? "You declined in your wallet." : /insufficient/i.test(text) ? `Not enough OKB: Pro costs ${okb(pro.priceWei)} plus a tiny network fee.` : `Not done: ${text}`,
      "bad",
    );
  } finally {
    button.disabled = false;
  }
};

// ---------------------------------------------------------------- treasury: collect Pro payments
// Shown only to the wallet the contract pays (its treasury). withdraw() always pays the treasury,
// whoever calls it, so this button cannot send the money anywhere else.
// function codes of LaunchpadV2 (checked against the compiled contract): treasury() and withdraw()
const TREASURY_CALL = "0x61d027b3" as Hex;
const WITHDRAW_CALL = "0x3ccfd60b" as Hex;
const readTreasury = async (): Promise<{ treasury: string; balance: bigint } | null> => {
  const wallet = findWallet();
  if (!wallet || !state.status || !state.limits?.pro) return null; // Pro (and so the treasury) exists on v2 only
  const to = state.status.launchpad;
  const raw = (await wallet.request({ method: "eth_call", params: [{ to, data: TREASURY_CALL }, "latest"] })) as string;
  if (!/^0x[0-9a-fA-F]{64}$/.test(raw)) return null;
  const treasury = `0x${raw.slice(26)}`; // the address is the last 20 bytes of the 32-byte answer
  const balance = BigInt((await wallet.request({ method: "eth_getBalance", params: [to, "latest"] })) as string);
  return { treasury, balance };
};

const showTreasury = async () => {
  const box = $("treasury");
  try {
    const t = await readTreasury();
    if (!t || !state.address || t.treasury.toLowerCase() !== state.address.toLowerCase()) { box.hidden = true; return; }
    $("treasury-amount").textContent = okb(t.balance.toString());
    $<HTMLButtonElement>("collect").disabled = t.balance === 0n;
    box.hidden = false;
  } catch {
    box.hidden = true; // could not read the chain through the wallet: show nothing rather than a wrong number
  }
};

const onCollect = async () => {
  const wallet = findWallet();
  if (!wallet || !state.status || !state.address) return;
  const button = $<HTMLButtonElement>("collect");
  button.disabled = true;
  try {
    await ensureXLayer(wallet);
    setStatus("collect-status", "Confirm in your wallet. You only pay the small network fee…");
    const hash = (await wallet.request({
      method: "eth_sendTransaction",
      params: [{ from: state.address, to: state.status.launchpad, data: WITHDRAW_CALL }],
    })) as Hex;
    setStatus("collect-status", "Sent. Waiting for X Layer…");
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      const t = await readTreasury();
      if (t && t.balance === 0n) {
        $("treasury-amount").textContent = okb("0");
        const link = document.createElement("a");
        link.href = EXPLORER_TX + hash;
        link.target = "_blank";
        link.rel = "noopener";
        link.textContent = "See the transaction";
        const el = $("collect-status");
        el.className = "status ok";
        el.replaceChildren("Collected to your wallet. ", link);
        return;
      }
    }
    setStatus("collect-status", `Not confirmed yet. Check ${EXPLORER_TX}${hash} and reload.`, "bad");
    button.disabled = false;
  } catch (error: any) {
    setStatus("collect-status", error?.code === 4001 ? "You declined in your wallet." : `Not done: ${String(error?.message ?? error)}`, "bad");
    button.disabled = false;
  }
};

// ---------------------------------------------------------------- step 2: files
const showReport = (check: SiteCheck) => {
  const report = $("report");
  report.replaceChildren();
  const summary = document.createElement("p");
  summary.className = "summary";
  summary.textContent = check.ok
    ? `${check.files.length} file${check.files.length === 1 ? "" : "s"}, ${kb(check.totalBytes)}: all checks passed`
    : `${check.errors.length} problem${check.errors.length === 1 ? "" : "s"} to fix before launching`;
  report.append(summary);
  for (const [kind, list] of [["error", check.errors], ["warning", check.warnings]] as const) {
    for (const p of list) {
      const el = document.createElement("p");
      el.className = `problem ${kind}`;
      el.textContent = `${p.path === "*" ? "" : `${p.path}: `}${p.problem}`;
      report.append(el);
    }
  }
  const ul = document.createElement("ul");
  for (const f of [...check.files].sort((a, b) => a.path.localeCompare(b.path))) {
    const li = document.createElement("li");
    const path = document.createElement("span");
    path.className = "path";
    path.textContent = f.path;
    const size = document.createElement("span");
    size.className = "size";
    size.textContent = kb(f.size);
    li.append(path, size);
    ul.append(li);
  }
  report.append(ul);
};

const onFiles = (files: SiteFile[]) => {
  state.files = files;
  state.check = checkSite(files, maxBytes());
  $("drop-sub").textContent = files.length ? `${files.length} file${files.length === 1 ? "" : "s"} chosen` : "That folder looks empty";
  showReport(state.check);
  $("preview-row").hidden = !files.some((f) => f.path === "index.html");
  refreshReady();
};

// ---------------------------------------------------------------- preview (before launching)
let stopPreview: (() => void) | null = null;
const PREVIEW_INTRO = "This is how your site will look. Nothing is uploaded or signed until you launch.";
const setPreviewSize = (phone: boolean) => {
  $("preview-stage").classList.toggle("phone", phone);
  $("pv-desktop").setAttribute("aria-pressed", String(!phone));
  $("pv-phone").setAttribute("aria-pressed", String(phone));
};
const openPreview = () => {
  if (!state.files.some((f) => f.path === "index.html")) return;
  stopPreview?.();
  const frame = document.createElement("iframe");
  frame.title = "Preview of your site";
  $("preview-stage").replaceChildren(frame);
  $("preview-page").textContent = "";
  $("preview-note").textContent = PREVIEW_INTRO;
  stopPreview = startPreview(frame, state.files, {
    onShown: (path, notes) => {
      $("preview-page").textContent = path === "index.html" ? "" : `: ${path}`;
      $("preview-note").textContent = notes.length ? notes.join(" ") : PREVIEW_INTRO;
    },
    onExternal: (href) => {
      $("preview-note").textContent = `That link goes outside your site (${href}). The preview only opens your own pages.`;
    },
  });
  $<HTMLDialogElement>("preview").showModal();
};
const closePreview = () => {
  stopPreview?.();
  stopPreview = null;
  $("preview-stage").replaceChildren(); // the site's code stops running
  const d = $<HTMLDialogElement>("preview");
  if (d.open) d.close();
};

// ---------------------------------------------------------------- step 3: name
let nameTimer: number | undefined;
let nameAsked = "";

function setName(value: string, locked: boolean) {
  const input = $<HTMLInputElement>("name");
  input.value = value;
  input.readOnly = locked;
  onName();
}

function onName() {
  const input = $<HTMLInputElement>("name");
  const value = input.value.trim().toLowerCase();
  if (input.value !== value) input.value = value;
  state.name = value;
  state.nameOk = false;
  $("url-name").textContent = value || "your-name";
  window.clearTimeout(nameTimer);
  if (!value) return refreshReady(), setStatus("name-status", "3 to 32 characters: lowercase letters, numbers and dashes.");
  if (!isValidFolder(value)) return refreshReady(), setStatus("name-status", "Use 3 to 32 characters: a-z, 0-9 and dashes, not starting or ending with a dash.", "bad");
  if (state.ownedFolder) {
    state.nameOk = value === state.ownedFolder;
    setStatus("name-status", state.nameOk ? "This is your room. Your new upload replaces the old one." : "Each wallet has one room.", state.nameOk ? "ok" : "bad");
    return refreshReady();
  }
  setStatus("name-status", "Checking…");
  nameTimer = window.setTimeout(async () => {
    nameAsked = value;
    try {
      const site = await getSite(value);
      if (nameAsked !== state.name) return; // the user kept typing
      state.nameOk = !site.taken;
      setStatus("name-status", site.taken ? "That room is taken. Try another name." : "Free. It can be yours.", site.taken ? "bad" : "ok");
    } catch {
      setStatus("name-status", "Could not reach the Launchpad to check this name.", "bad");
    }
    refreshReady();
  }, 400);
  refreshReady();
}

// ---------------------------------------------------------------- progress animation
// The relayer answers once, at the end, so only "signed" and "sent" are ticked as they happen.
// While X Layer works, the caption cycles through what the relayer does, with a real elapsed timer.
const CHAIN_CAPTIONS = [
  "Circuit #10 is checking the rule…",
  "Writing your files into your room…",
  "Each file goes on chain in pieces of up to 24 KB…",
  "Reading your files back to verify them…",
];

const progress = (() => {
  let timer: number | undefined;
  let started = 0;
  let caption = 0;
  const stage = (id: string, mode: "" | "active" | "done") => ($(id).className = mode);
  const setCaption = (text: string) => {
    const c = $("caption");
    c.textContent = text;
    c.classList.remove("fade");
    void c.offsetWidth; // restart the fade-in
    c.classList.add("fade");
  };
  const stop = () => window.clearInterval(timer);
  return {
    start() {
      stop();
      $("progress").hidden = false;
      $("progress").classList.remove("finishing");
      stage("stage-sign", "active");
      stage("stage-send", "");
      stage("stage-chain", "");
      $("elapsed").textContent = "";
      setCaption("Check the message in your wallet, then sign. Signing is free.");
    },
    signed() {
      stage("stage-sign", "done");
      stage("stage-send", "active");
      setCaption("Sending your files and signature to the Launchpad…");
    },
    sent() {
      stage("stage-send", "done");
      stage("stage-chain", "active");
      started = Date.now();
      caption = 0;
      setCaption(CHAIN_CAPTIONS[0]);
      timer = window.setInterval(() => {
        const s = Math.floor((Date.now() - started) / 1000);
        $("elapsed").textContent = `${s} s`;
        if (s > 0 && s % 3 === 0) setCaption(CHAIN_CAPTIONS[(caption = (caption + 1) % CHAIN_CAPTIONS.length)]);
      }, 1000);
    },
    async finish(ok: boolean) {
      stop();
      if (ok) {
        stage("stage-chain", "done");
        $("progress").classList.add("finishing");
        setCaption("Done.");
        await new Promise((r) => window.setTimeout(r, 600)); // let the tape reach the end
      }
      $("progress").hidden = true;
    },
  };
})();

// ---------------------------------------------------------------- step 4: sign and launch
const EXPLORER_TX = "https://www.oklink.com/x-layer/tx/";
const REASONS: Record<number, string> = {
  1: "The signature was not valid.",
  2: "This wallet already has a free site.",
  3: "That room name is taken.",
  4: "Today's free launches are used up. Try again tomorrow.",
  5: "This wallet does not own that room.",
  6: "Today's update limit for this site is used up. Try again tomorrow.",
};

const toBase64 = (bytes: Uint8Array): string => {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};

/** A 64-bit random number, so every signature is single-use. */
const randomNonce = (): bigint => {
  const b = crypto.getRandomValues(new Uint32Array(2));
  return (BigInt(b[0]) << 32n) | BigInt(b[1]);
};

const el = (tag: string, text?: string, cls?: string) => {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (cls) e.className = cls;
  return e;
};

/** A link that opens X (Twitter) with a ready-made post about the site; the user only presses Post. */
const shareOnX = (siteUrl: string, updated: boolean, proofTx?: string): HTMLAnchorElement => {
  const lines = [
    `Just ${updated ? "updated" : "launched"} my website fully onchain on @XLayerOfficial with DeWEB Launchpad.`,
    "Free to launch, no server, built on @TapeOutWorld.",
    "",
    `Site: ${siteUrl}`,
  ];
  if (proofTx) lines.push(`Proof: ${EXPLORER_TX}${proofTx}`); // the "published" transaction: anyone can check it
  const intent = new URL("https://x.com/intent/tweet");
  intent.searchParams.set("text", lines.join("\n"));
  intent.searchParams.set("hashtags", "XLayer");
  const a = el("a", "Share on X", "btn share ring") as HTMLAnchorElement;
  a.href = intent.toString();
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  return a;
};

const showResult = (kind: "live" | "refused", build: (box: HTMLElement) => void) => {
  const box = $("result");
  box.replaceChildren();
  box.className = `result ${kind}`;
  box.hidden = false;
  build(box);
};

const txList = (transactions: any): HTMLElement => {
  const ul = el("ul");
  const add = (label: string, hash: string) => {
    const li = el("li");
    const a = el("a", `${label}: ${hash.slice(0, 10)}…${hash.slice(-6)}`) as HTMLAnchorElement;
    a.href = EXPLORER_TX + hash;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    li.append(a);
    ul.append(li);
  };
  if (transactions?.submit) add("circuit #10 decision", transactions.submit);
  for (const [path, hashes] of Object.entries(transactions?.files ?? {})) (hashes as string[]).forEach((h, i) => add(`${path}${(hashes as string[]).length > 1 ? ` part ${i + 1}` : ""}`, h));
  if (transactions?.finish) add("published", transactions.finish);
  return ul;
};

const onLaunch = async () => {
  const wallet = findWallet();
  if (!wallet || !state.address || !state.check?.ok || !state.nameOk || !state.status) return;
  const button = $<HTMLButtonElement>("launch");
  state.busy = true;
  button.disabled = true;
  $<HTMLButtonElement>("disconnect").disabled = true; // no disconnecting mid-launch
  $("result").hidden = true;
  try {
    // what you sign: your room, a fingerprint of your files, and an expiry one hour away
    const manifest = buildManifest(state.check.files);
    const action = state.ownedFolder ? 1 : 0;
    const r: SignableRequest = {
      action,
      user: state.address,
      folder: state.name,
      manifestRoot: manifest.root,
      totalBytes: manifest.totalBytes,
      nonce: randomNonce(),
      deadline: BigInt(Math.floor(Date.now() / 1000) + 3600),
    };
    const domain = requestDomain(state.status.chainId, state.status.launchpad, domainVersion());
    const typedData = {
      types: {
        EIP712Domain: [
          { name: "name", type: "string" },
          { name: "version", type: "string" },
          { name: "chainId", type: "uint256" },
          { name: "verifyingContract", type: "address" },
        ],
        ...requestTypes,
      },
      domain,
      primaryType: "Request",
      message: { ...r, nonce: r.nonce.toString(), deadline: r.deadline.toString() },
    };

    setStatus("launch-status", "");
    progress.start();
    await ensureXLayer(wallet);
    const signature = (await wallet.request({ method: "eth_signTypedData_v4", params: [state.address, JSON.stringify(typedData)] })) as Hex;
    const signer = await recoverRequestSigner(r, state.status.chainId, state.status.launchpad, signature, domainVersion());
    if (signer.toLowerCase() !== state.address.toLowerCase()) throw new Error("the wallet signed with a different account");

    progress.signed();
    const launching = postLaunch({
      request: { action, user: r.user, folder: r.folder, manifestRoot: r.manifestRoot, totalBytes: r.totalBytes, nonce: r.nonce.toString(), deadline: r.deadline.toString() },
      signature,
      files: state.files.map((f) => ({ path: f.path, data: toBase64(f.bytes) })),
    });
    progress.sent(); // the request is on its way; the relayer now works on X Layer
    const res = await launching;
    await progress.finish(res.ok);

    if (res.ok) {
      const d = res.data;
      showResult("live", (box) => {
        const h = el("h3", action === 1 ? "Your site is updated" : "Your site is live");
        if (d.verified) h.append(el("span", "Verified on X Layer", "badge"));
        const a = el("a", d.url, "link") as HTMLAnchorElement;
        a.href = d.url;
        a.target = "_blank";
        a.rel = "noopener";
        const actions = el("div", undefined, "share-row");
        actions.append(shareOnX(d.url, action === 1, d.transactions?.finish));
        box.append(h, a, actions, el("p", "Every file was read back from the blockchain and matched what you signed. Upload again from this wallet to update it at the same link.", "small"), txList(d.transactions));
      });
      state.ownedFolder = r.folder;
      setName(r.folder, true);
      setStatus("launch-status", "To change your site later, choose a new folder here and sign again.");
    } else {
      const errors = res.data?.errors;
      showResult("refused", (box) => {
        if (errors?.stage === "circuit" && errors.reasonCode) {
          box.append(el("h3", "Circuit #10 said no"), el("p", REASONS[errors.reasonCode] ?? errors.reason), el("p", "Nothing was sent and nothing was spent.", "small"));
        } else if (errors?.stage === "check") {
          box.append(el("h3", "Your files need a fix"));
          for (const e of errors.errors ?? []) box.append(el("p", `${e.path === "*" ? "" : `${e.path}: `}${e.problem}`));
        } else {
          box.append(el("h3", res.status === 503 ? "The Launchpad is busy" : "That did not go through"), el("p", typeof errors === "string" ? errors : res.data?.message ?? `The service answered ${res.status}.`));
          if (errors?.transactions || res.data?.transactions) box.append(txList(errors?.transactions ?? res.data?.transactions));
        }
      });
      setStatus("launch-status", "", "");
    }
  } catch (error: any) {
    await progress.finish(false);
    const declined = error?.code === 4001;
    setStatus("launch-status", declined ? "You declined in your wallet. Nothing was sent." : `Could not launch: ${error?.message ?? error}`, declined ? "" : "bad");
  } finally {
    state.busy = false;
    refreshReady(true); // the button comes back; the message about what just happened stays
  }
};

// ---------------------------------------------------------------- start
const start = async () => {
  $("connect").addEventListener("click", onConnect);
  $("disconnect").addEventListener("click", onDisconnect);
  // If the user switches or locks accounts in the wallet, the page must not keep acting for the old one.
  findWallet()?.on?.("accountsChanged", (accounts: string[]) => {
    if (!state.address || state.busy) return;
    if (accounts?.[0]?.toLowerCase() !== state.address.toLowerCase())
      forgetWallet("Your wallet switched accounts. Connect again to continue.");
  });

  const picker = $<HTMLInputElement>("picker");
  const drop = $("drop");
  picker.addEventListener("change", async () => picker.files && onFiles(await fromPicker(picker.files)));
  drop.addEventListener("keydown", (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), picker.click()));
  drop.addEventListener("dragover", (e) => (e.preventDefault(), drop.classList.add("over")));
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", async (e) => {
    e.preventDefault();
    drop.classList.remove("over");
    if (e.dataTransfer?.items) onFiles(await fromDrop(e.dataTransfer.items));
  });

  $("name").addEventListener("input", onName);
  $("launch").addEventListener("click", onLaunch);
  $("upgrade").addEventListener("click", onUpgrade);
  $("collect").addEventListener("click", onCollect);
  $("preview-open").addEventListener("click", openPreview);
  $("preview-close").addEventListener("click", closePreview);
  $("preview").addEventListener("close", closePreview);
  $("pv-desktop").addEventListener("click", () => setPreviewSize(false));
  $("pv-phone").addEventListener("click", () => setPreviewSize(true));

  try {
    const [status, limits] = await Promise.all([getStatus(), getLimits()]);
    state.status = status;
    state.limits = limits;
    $("max-size").textContent = kb(limits.maxSiteBytes);
    $("net").textContent = `X Layer: ${limits.launchesLeftToday} of ${limits.dailyLaunchCap} free launches left today`;
  } catch {
    // refreshReady shows that the service cannot be reached
  }
  refreshReady();
};

start();
