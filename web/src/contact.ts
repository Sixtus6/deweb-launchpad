// "Contact us": the visitor's message is sealed in this browser to the inbox key (TapeSend, TAP-10),
// then the relayer delivers the sealed bytes on X Layer from the mailroom container and pays the gas.
// Nobody on the way (the relayer included) can read it: only the inbox holder's wallet can.
import { bytesToHex, encodeContent, hexToBytes, seal } from "./vendor/tapesend/index.js";
import { ContactSetup, getContactSetup, postContact } from "./relayer";

const EXPLORER_TX = "https://www.oklink.com/x-layer/tx/";
const BODY_MAX = 4000; // characters; a sealed message must stay under 16,000 bytes
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const say = (text: string, tone: "" | "ok" | "bad" = "") => {
  const el = $("contact-status");
  el.textContent = text;
  el.className = `status${tone ? ` ${tone}` : ""}`;
};

let setup: ContactSetup | null = null;
let sending = false;

const refresh = () => {
  const body = $<HTMLTextAreaElement>("contact-body").value.trim();
  $<HTMLButtonElement>("contact-send").disabled = sending || !setup?.canSend || body.length === 0;
  $("contact-count").textContent = `${$<HTMLTextAreaElement>("contact-body").value.length} / ${BODY_MAX}`;
};

/** Builds the sealed message: only the inbox key can open it, and it is bound to inbox, mailroom and Hub. */
export const sealContact = (s: ContactSetup, subject: string, body: string): string => {
  if (!s.inbox.key) throw new Error("the inbox has no key yet");
  const content = encodeContent({ subject, body, ts: Math.floor(Date.now() / 1000) });
  const payload = seal({
    content,
    recipients: [hexToBytes(s.inbox.key, 32)],
    to: s.inbox.endpoint,
    from: s.mailroom.endpoint,
    hub: s.hub,
    chainId: s.chainId,
  });
  return bytesToHex(payload);
};

const onSend = async () => {
  if (!setup || sending) return;
  const topic = $<HTMLSelectElement>("contact-topic").value;
  const text = $<HTMLTextAreaElement>("contact-body").value.trim();
  const reach = $<HTMLInputElement>("contact-reach").value.trim();
  const body = reach ? `${text}\n\nReply to: ${reach}` : text;

  sending = true;
  refresh();
  $("contact-result").hidden = true;
  try {
    say("Sealing your message in this browser…");
    const payload = sealContact(setup, topic, body);
    say("Delivering it on X Layer…");
    const res = await postContact(payload);
    if (!res.ok) {
      const errors = res.data?.errors;
      say(`Not sent: ${Array.isArray(errors) ? errors.join("; ") : (errors ?? res.data?.message ?? `the relayer answered ${res.status}`)}`, "bad");
      return;
    }
    say("Sent. Only the Launchpad owner can read it.", "ok");
    const link = document.createElement("a");
    link.href = EXPLORER_TX + res.data.transaction;
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = "See it on X Layer";
    const result = $("contact-result");
    result.replaceChildren("Your encrypted message is on chain. ", link);
    result.hidden = false;
    $<HTMLTextAreaElement>("contact-body").value = "";
  } catch (error: any) {
    say(`Not sent: ${error?.message ?? error}`, "bad");
  } finally {
    sending = false;
    refresh();
  }
};

export const startContact = async () => {
  $<HTMLTextAreaElement>("contact-body").maxLength = BODY_MAX;
  $("contact-body").addEventListener("input", refresh);
  $("contact-send").addEventListener("click", onSend);
  refresh();
  try {
    setup = await getContactSetup();
    if (!setup.canSend) say(`Messages are paused: ${setup.problems.join("; ")}.`, "bad");
    else say("");
  } catch (error: any) {
    say(`Messages are unavailable: ${error?.message ?? error}`, "bad");
  }
  refresh();
};
