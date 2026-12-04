// DeWEB Launchpad website: connect a wallet, pick a folder, name the room, sign, launch.
// User-supplied text (file and folder names) is only ever written with textContent, never as HTML.
import { checkSite, SiteCheck, SiteFile } from "../../relayer/src/lib/site/checkSite";
import { buildManifest } from "../../relayer/src/lib/site/manifest";
import { isValidFolder } from "../../relayer/src/lib/site/names";
import { recoverRequestSigner, requestDomain, requestTypes, SignableRequest } from "../../relayer/src/lib/site/request";
import { fromDrop, fromPicker } from "./folder";
import { getLimits, getOwner, getSite, getStatus, Limits, postLaunch, RELAYER_URL, Status } from "./relayer";
import { connect, disconnect, ensureXLayer, findWallet, short } from "./wallet";
import { startContact } from "./contact";

type Hex = `0x${string}`;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const state: {
  status: Status | null;
  busy: boolean;
  limits: Limits | null;
  address: Hex | null;
  ownedFolder: string | null; // the wallet's existing site, if any (then this is an update)
  files: SiteFile[];
  check: SiteCheck | null;
  name: string;
  nameOk: boolean;
} = { status: null, busy: false, limits: null, address: null, ownedFolder: null, files: [], check: null, name: "", nameOk: false };

const setStatus = (id: string, text: string, tone: "" | "ok" | "bad" = "") => {
  const el = $(id);
  el.textContent = text;
  el.className = `status${tone ? ` ${tone}` : ""}`;
};

// 1 KB = 1,000 bytes, matching "500 KB" (500,000 bytes) everywhere else.
const kb = (bytes: number) => (bytes < 1000 ? `${bytes} bytes` : `${(bytes / 1000).toFixed(bytes < 10_000 ? 1 : 0)} KB`);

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
  state.check = checkSite(files, state.limits?.maxSiteBytes ?? 500_000);
  $("drop-sub").textContent = files.length ? `${files.length} file${files.length === 1 ? "" : "s"} chosen` : "That folder looks empty";
  showReport(state.check);
  refreshReady();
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
    const domain = requestDomain(state.status.chainId, state.status.launchpad);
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
    const signer = await recoverRequestSigner(r, state.status.chainId, state.status.launchpad, signature);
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
        box.append(h, a, el("p", "Every file was read back from the blockchain and matched what you signed. Upload again from this wallet to update it at the same link.", "small"), txList(d.transactions));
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
startContact();
