// The owner's inbox page. Runs only on the owner's computer (npm run dev), never published on chain:
// every page in the shared container has the same web origin, so a key page there could be read by another site.
// Message text is shown with textContent only (never as HTML), after TapeSend's displayText rule.
import { bytesToHex, decodeContent, deriveKeyPair, displayText, hexToBytes, isDeterministic, keyDerivationText, openPayload } from "./vendor/tapesend/index.js";
import { CONTACT, encodePublishKey, endpointOf } from "../../relayer/src/lib/contact/hub";
import { ContactSetup, getContactSetup, getInbox, InboxPage } from "./relayer";
import { connect, ensureXLayer, findWallet, short } from "./wallet";

type Hex = `0x${string}`;
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const PAGE = 20;
const EXPLORER = "https://www.oklink.com/x-layer";

const state: { setup: ContactSetup | null; address: Hex | null; secretKey: Uint8Array | null; loadedFrom: number } = {
  setup: null,
  address: null,
  secretKey: null,
  loadedFrom: 0,
};

const say = (id: string, text: string, tone: "" | "ok" | "bad" = "") => {
  const el = $(id);
  el.textContent = text;
  el.className = `status${tone ? ` ${tone}` : ""}`;
};

const utf8Hex = (text: string) => bytesToHex(new TextEncoder().encode(text));

/** The TapeSend key text for our inbox (#11 on processor #101, X Layer), exactly as the official client builds it. */
const keyText = (s: ContactSetup, holder: Hex) =>
  keyDerivationText({ tokenId: s.inbox.circuitId, cpuIndex: s.cpuIndex, container: s.inbox.container, holder, hub: s.hub, chainId: s.chainId, keyIndex: s.inbox.usable ? s.inbox.keyIndex : 0 });

const signKeyText = async (s: ContactSetup, holder: Hex): Promise<Hex> => {
  const wallet = findWallet();
  if (!wallet) throw new Error("no wallet found in this browser");
  return (await wallet.request({ method: "personal_sign", params: [utf8Hex(keyText(s, holder)), holder] })) as Hex;
};

const isHolder = () => !!state.setup && !!state.address && state.address.toLowerCase() === state.setup.inbox.holder.toLowerCase();

const show = () => {
  const s = state.setup;
  $("key-section").hidden = !(s && isHolder() && !s.inbox.usable);
  $("read-section").hidden = !(s && isHolder() && s.inbox.usable);
  $("read-lock").hidden = !state.secretKey;
  $("read-open").hidden = !!state.secretKey;
};

const loadSetup = async () => {
  state.setup = await getContactSetup();
  const s = state.setup;
  $("inbox-about").textContent =
    `Inbox: circuit #${s.inbox.circuitId}@${s.cpuIndex}, container ${short(s.inbox.container)}, held by ${short(s.inbox.holder)}. ` +
    (s.inbox.usable ? `Key published (version ${s.inbox.version}).` : "No key yet.") +
    (s.hubImplementationOk ? "" : " Warning: the Hub runs code the relayer has not accepted, so messages are paused.");
};

const onConnect = async () => {
  try {
    const wallet = findWallet();
    if (!wallet) return say("inbox-wallet", "No wallet found. Install OKX Wallet (or another browser wallet) and reload.", "bad");
    state.address = await connect(wallet);
    await ensureXLayer(wallet);
    if (!isHolder()) return say("inbox-wallet", `${short(state.address)} does not hold the inbox. Connect ${short(state.setup!.inbox.holder)}.`, "bad");
    say("inbox-wallet", `Connected: ${short(state.address)}, the inbox holder.`, "ok");
  } catch (error: any) {
    say("inbox-wallet", error?.code === 4001 ? "You declined in your wallet." : `Could not connect: ${error?.message ?? error}`, "bad");
  } finally {
    show();
  }
};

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
    const { publicKey } = deriveKeyPair({ tokenId: s.inbox.circuitId, cpuIndex: s.cpuIndex, container: s.inbox.container, holder: state.address, hub: s.hub, chainId: s.chainId, keyIndex: 0, signature: first });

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
        say("key-status", "Your inbox key is published. Visitors can now send you sealed messages.", "ok");
        return;
      }
    }
    say("key-status", `Not confirmed yet. Check ${EXPLORER}/tx/${hash} and reload this page.`, "bad");
  } catch (error: any) {
    say("key-status", error?.code === 4001 ? "You declined in your wallet." : `Not done: ${error?.message ?? error}`, "bad");
  } finally {
    button.disabled = false;
    show();
  }
};

const renderItem = (s: ContactSetup, item: InboxPage["items"][number], inbox: Hex) => {
  const li = document.createElement("li");
  li.className = "message";
  const meta = document.createElement("p");
  meta.className = "meta";
  const when = new Date(item.timestamp * 1000).toLocaleString();
  const via = item.from.toLowerCase() === s.mailroom.container.toLowerCase() ? "via the Launchpad" : `from container ${short(item.from)}`;
  meta.textContent = `#${item.index} · ${when} · ${via}`;
  const subject = document.createElement("h3");
  const body = document.createElement("p");
  body.className = "body";
  try {
    if (!item.payload || !item.verified) throw new Error("its content does not match what the Hub recorded");
    const opened = openPayload({ payload: hexToBytes(item.payload), secretKey: state.secretKey!, to: inbox, from: endpointOf(item.from), hub: s.hub, ref: item.ref, chainId: s.chainId });
    if (opened.kind !== "sealed") throw new Error("it was not encrypted");
    const m = decodeContent(opened.content);
    if (m.kind !== "message") throw new Error("it uses a newer message format");
    subject.textContent = displayText(m.subject || "(no subject)");
    body.textContent = displayText(m.body);
  } catch (error: any) {
    li.classList.add("bad");
    subject.textContent = "Could not open this message";
    body.textContent = String(error?.message ?? error);
  }
  li.append(meta, subject, body);
  return li;
};

/** Loads one page of messages, newest first, below what is already shown. */
const loadMessages = async (fromIndex: number | null) => {
  const s = state.setup!;
  const head = await getInbox(0, 1);
  const end = fromIndex ?? head.count;
  const start = Math.max(0, end - PAGE);
  if (end === 0) return say("read-status", "No messages yet.", "ok");
  const page = await getInbox(start, end - start);
  const list = $("messages");
  for (const item of [...page.items].reverse()) list.append(renderItem(s, item, page.endpoint));
  state.loadedFrom = start;
  $("read-more").hidden = start === 0;
  say("read-status", `${head.count} message${head.count === 1 ? "" : "s"} in your inbox.`, "ok");
};

const onOpen = async () => {
  const s = state.setup;
  if (!s || !state.address || !isHolder()) return;
  try {
    say("read-status", "Sign in your wallet to unlock (free)…");
    const signature = await signKeyText(s, state.address);
    const { secretKey, publicKey } = deriveKeyPair({ tokenId: s.inbox.circuitId, cpuIndex: s.cpuIndex, container: s.inbox.container, holder: state.address, hub: s.hub, chainId: s.chainId, keyIndex: s.inbox.keyIndex, signature });
    if (bytesToHex(publicKey).toLowerCase() !== s.inbox.key?.toLowerCase()) throw new Error("this signature does not make the key that is published on the Hub");
    state.secretKey = secretKey;
    $("messages").replaceChildren();
    show();
    await loadMessages(null);
  } catch (error: any) {
    say("read-status", error?.code === 4001 ? "You declined in your wallet." : `Could not unlock: ${error?.message ?? error}`, "bad");
  }
};

const onLock = () => {
  state.secretKey?.fill(0);
  state.secretKey = null;
  $("messages").replaceChildren();
  $("read-more").hidden = true;
  say("read-status", "Locked.");
  show();
};

const start = async () => {
  $("inbox-connect").addEventListener("click", onConnect);
  $("key-create").addEventListener("click", onCreateKey);
  $("read-open").addEventListener("click", onOpen);
  $("read-lock").addEventListener("click", onLock);
  $("read-more").addEventListener("click", () => loadMessages(state.loadedFrom).catch((e) => say("read-status", String(e?.message ?? e), "bad")));
  try {
    await loadSetup();
    if (state.setup!.inbox.circuitId !== CONTACT.inboxCircuitId) say("inbox-wallet", "Unexpected inbox circuit.", "bad");
  } catch (error: any) {
    $("inbox-about").textContent = `Cannot load the inbox: ${error?.message ?? error}`;
  }
  show();
};

start();
