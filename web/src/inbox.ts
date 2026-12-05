// The owner's inbox page. Runs only on the owner's computer (npm run dev), never published on chain:
// every page in the shared container has the same web origin, so a key page there could be read by another site.
// Message text is shown with textContent only (never as HTML), after TapeSend's displayText rule.
import { bytesToHex, decodeContent, deriveKeyPair, displayText, hexToBytes, isDeterministic, keyDerivationText, openPayload } from "./vendor/tapesend/index.js";
import { encodePublishKey, endpointOf } from "../../relayer/src/lib/contact/hub";
import { ContactSetup, getContactSetup, getInbox, InboxPage } from "./relayer";
import { connect, disconnect, ensureXLayer, findWallet, short } from "./wallet";

type Hex = `0x${string}`;
type Item = InboxPage["items"][number];
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const PAGE = 20;
const EXPLORER = "https://www.oklink.com/x-layer";

const state: { setup: ContactSetup | null; address: Hex | null; secretKey: Uint8Array | null; loadedFrom: number; total: number } = {
  setup: null,
  address: null,
  secretKey: null,
  loadedFrom: 0,
  total: 0,
};

const say = (id: string, text: string, tone: "" | "ok" | "bad" = "") => {
  const el = $(id);
  el.textContent = text;
  el.className = `status${tone ? ` ${tone}` : ""}`;
};

// ---------------------------------------------------------------- read marks (this browser only; a convenience)
const READ_KEY = "deweb-inbox-read";
const readSet = (): Set<number> => {
  try {
    return new Set(JSON.parse(localStorage.getItem(READ_KEY) ?? "[]"));
  } catch {
    return new Set();
  }
};
const markRead = (index: number) => {
  try {
    const s = readSet();
    s.add(index);
    localStorage.setItem(READ_KEY, JSON.stringify([...s]));
  } catch {
    // storage unavailable: the dot simply stays
  }
};

// ---------------------------------------------------------------- key text
const utf8Hex = (text: string) => bytesToHex(new TextEncoder().encode(text));
const keyInput = (s: ContactSetup, holder: Hex) => ({
  tokenId: s.inbox.circuitId,
  cpuIndex: s.cpuIndex,
  container: s.inbox.container,
  holder,
  hub: s.hub,
  chainId: s.chainId,
  keyIndex: s.inbox.usable ? s.inbox.keyIndex : 0,
});
const signKeyText = async (s: ContactSetup, holder: Hex): Promise<Hex> => {
  const wallet = findWallet();
  if (!wallet) throw new Error("no wallet found in this browser");
  return (await wallet.request({ method: "personal_sign", params: [utf8Hex(keyDerivationText(keyInput(s, holder))), holder] })) as Hex;
};

const isHolder = () => !!state.setup && !!state.address && state.address.toLowerCase() === state.setup.inbox.holder.toLowerCase();

// ---------------------------------------------------------------- the checklist and panels
const setTask = (id: string, mode: "done" | "active" | "waiting") => ($(id).className = `task ${mode}`);

const render = () => {
  const s = state.setup;
  const connected = isHolder();
  const keyed = !!s?.inbox.usable;
  const unlocked = !!state.secretKey;

  setTask("task-connect", connected ? "done" : "active");
  setTask("task-key", keyed ? "done" : connected ? "active" : "waiting");
  setTask("task-unlock", unlocked ? "done" : connected && keyed ? "active" : "waiting");
  const done = [connected, keyed, unlocked].filter(Boolean).length;
  $("progress-text").textContent = done === 3 ? "All set" : `${done} of 3 done`;
  $("progress-bar").style.width = `${(done / 3) * 100}%`;

  const chip = $("account-chip");
  chip.textContent = state.address ? short(state.address) : "Not connected";
  chip.className = `chip${state.address ? (connected ? " ok" : " bad") : ""}`;
  $("inbox-switch").hidden = !state.address || connected;
  $("inbox-disconnect").hidden = !state.address;
  $("inbox-connect").textContent = state.address ? "Connect again" : "Connect wallet";

  $("read-lock").hidden = !unlocked;
  $("mail-locked").hidden = unlocked;
  $("mail-empty").hidden = !unlocked || state.total > 0;
  $("mail-count").textContent = unlocked && state.total > 0 ? `(${state.total})` : "";
};

const loadSetup = async () => {
  state.setup = await getContactSetup();
  const s = state.setup;
  $("box-addr").textContent = `circuit #${s.inbox.circuitId}@${s.cpuIndex} on X Layer`;
  $("fact-container").textContent = short(s.inbox.container);
  $("fact-holder").textContent = short(s.inbox.holder);
  $("fact-key").textContent = s.inbox.usable ? `published (v${s.inbox.version})` : "not yet";
  if (!s.hubImplementationOk) say("inbox-wallet", "The Hub runs code the relayer has not accepted, so messages are paused.", "bad");
};

// ---------------------------------------------------------------- step 1: connect
const checkAccount = () => {
  if (!state.address) return;
  if (isHolder()) say("inbox-wallet", "This wallet holds the inbox.", "ok");
  else
    say(
      "inbox-wallet",
      `${short(state.address)} does not hold the inbox. In your wallet, switch to ${short(state.setup!.inbox.holder)}, or use "Use another account".`,
      "bad",
    );
};

const onConnect = async () => {
  try {
    const wallet = findWallet();
    if (!wallet) return say("inbox-wallet", "No wallet found. Install OKX Wallet (or another browser wallet) and reload.", "bad");
    state.address = await connect(wallet);
    await ensureXLayer(wallet);
    checkAccount();
  } catch (error: any) {
    say("inbox-wallet", error?.code === 4001 ? "You declined in your wallet." : `Could not connect: ${error?.message ?? error}`, "bad");
  } finally {
    render();
  }
};

/** Asks the wallet to show its account picker again (wallets that support EIP-2255). */
const onSwitch = async () => {
  const wallet = findWallet();
  if (!wallet) return;
  try {
    await wallet.request({ method: "wallet_requestPermissions", params: [{ eth_accounts: {} }] });
    const accounts = (await wallet.request({ method: "eth_accounts" })) as Hex[];
    state.address = accounts?.[0] ?? null;
    checkAccount();
  } catch (error: any) {
    say("inbox-wallet", error?.code === 4001 ? "You closed the account picker." : `Switch the account in your wallet, then press Connect again.`, "bad");
  } finally {
    render();
  }
};

/** The wallet switched accounts: forget the key and check the new account. */
const onAccountsChanged = (accounts: string[]) => {
  state.address = (accounts?.[0] as Hex) ?? null;
  lock("Locked: the wallet switched accounts.");
  if (state.address) checkAccount();
  else say("inbox-wallet", "");
  render();
};

/** Forgets the wallet: locks the messages, asks the wallet to forget this page (where supported), resets step 1. */
const onDisconnect = async () => {
  const wallet = findWallet();
  if (wallet) await disconnect(wallet);
  lock();
  state.address = null;
  say("inbox-wallet", "Disconnected.");
  say("key-status", "");
  render();
};

// ---------------------------------------------------------------- step 2: create the key
const onCreateKey = async () => {
  const s = state.setup;
  if (!s || !state.address || !isHolder()) return;
  const wallet = findWallet()!;
  const button = $<HTMLButtonElement>("key-create");
  button.disabled = true;
  try {
    say("key-status", "Sign the TapeSend text in your wallet (1 of 2)…");
    const first = await signKeyText(s, state.address);
    say("key-status", "Sign the same text once more (2 of 2): this checks your wallet always gives the same key…");
    const second = await signKeyText(s, state.address);
    if (!isDeterministic(first, second)) throw new Error("your wallet gave two different signatures for the same text, so it cannot hold a TapeSend key");
    const { publicKey } = deriveKeyPair({ ...keyInput(s, state.address), keyIndex: 0, signature: first });

    say("key-status", "Confirm the transaction that publishes your public key (a tiny gas fee from this wallet)…");
    const hash = (await wallet.request({
      method: "eth_sendTransaction",
      params: [{ from: state.address, to: s.hub, data: encodePublishKey(bytesToHex(publicKey) as Hex, 0) }],
    })) as Hex;
    say("key-status", `Sent (${short(hash)}). Waiting for X Layer to confirm…`);
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      await loadSetup();
      if (state.setup!.inbox.usable) {
        if (state.setup!.inbox.key?.toLowerCase() !== bytesToHex(publicKey).toLowerCase()) throw new Error("the published key differs from the one made here");
        say("key-status", "Your inbox key is published.", "ok");
        return;
      }
    }
    say("key-status", `Not confirmed yet. Check ${EXPLORER}/tx/${hash} and reload this page.`, "bad");
  } catch (error: any) {
    say("key-status", error?.code === 4001 ? "You declined in your wallet." : `Not done: ${error?.message ?? error}`, "bad");
  } finally {
    button.disabled = false;
    render();
  }
};

// ---------------------------------------------------------------- step 3: unlock and read
const openItem = (s: ContactSetup, item: Item, inbox: Hex): { subject: string; body: string; bad: boolean } => {
  try {
    if (!item.payload || !item.verified) throw new Error("its content does not match what the Hub recorded");
    const opened = openPayload({ payload: hexToBytes(item.payload), secretKey: state.secretKey!, to: inbox, from: endpointOf(item.from), hub: s.hub, ref: item.ref, chainId: s.chainId });
    if (opened.kind !== "sealed") throw new Error("it was not encrypted");
    const m = decodeContent(opened.content);
    if (m.kind !== "message") throw new Error("it uses a newer message format");
    return { subject: displayText(m.subject || "(no subject)"), body: displayText(m.body), bad: false };
  } catch (error: any) {
    return { subject: "Could not open this message", body: String(error?.message ?? error), bad: true };
  }
};

const when = (seconds: number) => {
  const d = new Date(seconds * 1000);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
};

const row = (s: ContactSetup, item: Item, inbox: Hex) => {
  const m = openItem(s, item, inbox);
  const li = document.createElement("li");
  li.className = `message${readSet().has(item.index) ? "" : " unread"}${m.bad ? " bad" : ""}`;

  const head = document.createElement("button");
  head.type = "button";
  head.setAttribute("aria-expanded", "false");
  const dot = document.createElement("span");
  dot.className = "dot";
  const subject = document.createElement("span");
  subject.className = "subject";
  subject.textContent = m.subject;
  const time = document.createElement("span");
  time.className = "when";
  time.textContent = when(item.timestamp);
  const preview = document.createElement("span");
  preview.className = "preview";
  preview.textContent = m.body.replace(/\s+/g, " ").slice(0, 140);
  head.append(dot, subject, time, preview);

  const reader = document.createElement("div");
  reader.className = "reader";
  reader.hidden = true;
  const from = document.createElement("p");
  from.className = "from";
  const via = item.from.toLowerCase() === s.mailroom.container.toLowerCase() ? "via the Contact us form" : `from container ${short(item.from)}`;
  from.textContent = `Message #${item.index}, ${new Date(item.timestamp * 1000).toLocaleString()}, ${via}`;
  const body = document.createElement("p");
  body.className = "body";
  body.textContent = m.body;
  reader.append(from, body);

  head.addEventListener("click", () => {
    const open = reader.hidden === true;
    reader.hidden = !open;
    li.classList.toggle("open", open);
    head.setAttribute("aria-expanded", String(open));
    if (open) {
      markRead(item.index);
      li.classList.remove("unread");
    }
  });
  li.append(head, reader);
  return li;
};

/** Loads one page of messages, newest first, below what is already shown. */
const loadMessages = async (fromIndex: number | null) => {
  const s = state.setup!;
  const head = await getInbox(0, 1);
  state.total = head.count;
  const end = fromIndex ?? head.count;
  const start = Math.max(0, end - PAGE);
  if (end > 0) {
    const page = await getInbox(start, end - start);
    const list = $("messages");
    for (const item of [...page.items].reverse()) list.append(row(s, item, page.endpoint));
  }
  state.loadedFrom = start;
  $("read-more").hidden = start === 0;
  say("read-status", "");
  render();
};

const onOpen = async () => {
  const s = state.setup;
  if (!s || !state.address || !isHolder()) return;
  try {
    say("read-status", "Sign in your wallet to unlock (free)…");
    const signature = await signKeyText(s, state.address);
    const { secretKey, publicKey } = deriveKeyPair({ ...keyInput(s, state.address), signature });
    if (bytesToHex(publicKey).toLowerCase() !== s.inbox.key?.toLowerCase()) throw new Error("this signature does not make the key that is published on the Hub");
    state.secretKey = secretKey;
    $("messages").replaceChildren();
    await loadMessages(null);
  } catch (error: any) {
    say("read-status", error?.code === 4001 ? "You declined in your wallet." : `Could not unlock: ${error?.message ?? error}`, "bad");
  } finally {
    render();
  }
};

const lock = (message = "Locked.") => {
  if (!state.secretKey) return;
  state.secretKey.fill(0);
  state.secretKey = null;
  state.total = 0;
  $("messages").replaceChildren();
  $("read-more").hidden = true;
  say("read-status", message);
};

const start = async () => {
  $("inbox-connect").addEventListener("click", onConnect);
  $("inbox-switch").addEventListener("click", onSwitch);
  $("inbox-disconnect").addEventListener("click", onDisconnect);
  $("key-create").addEventListener("click", onCreateKey);
  $("read-open").addEventListener("click", onOpen);
  $("read-lock").addEventListener("click", () => (lock(), render()));
  $("read-more").addEventListener("click", () => loadMessages(state.loadedFrom).catch((e) => say("read-status", String(e?.message ?? e), "bad")));
  findWallet()?.on?.("accountsChanged", onAccountsChanged);
  try {
    await loadSetup();
  } catch (error: any) {
    say("inbox-wallet", `Cannot load the inbox: ${error?.message ?? error}`, "bad");
  }
  render();
};

start();
