import { Request, Response } from "express";
import { hexToBytes } from "viem";
import Echo from "../../helpers/@response";
import { logger } from "../../helpers/@logger";
import { chainQueue } from "../../helpers/@queue";
import ServiceConfig from "../../constants/config";
import { CONTACT, checkSealedPayload } from "../../lib/contact/hub";
import { getHubReader, KeyInfo } from "../../lib/external/hub";
import { getChainWriter } from "../../lib/external/launchpadWriter";

type Hex = `0x${string}`;
const MAX_WAITING = 5;

// Messages sent today (UTC). Kept in memory: a restart resets it, which only ever allows a few more.
let today = { day: -1, count: 0 };
const dayNow = () => Math.floor(Date.now() / 86_400_000);
const sentToday = () => (today.day === dayNow() ? today.count : 0);
const countOne = () => {
  today = { day: dayNow(), count: sentToday() + 1 };
};
/** Tests only. */
export const resetContactCount = () => {
  today = { day: -1, count: 0 };
};

/** Everything a page needs to seal a message to the inbox, and whether the relayer can deliver it now. */
const readSetup = async () => {
  const hub = getHubReader();
  const [inbox, mailroom, implementation] = await Promise.all([
    hub.keyFor(CONTACT.inboxCircuitId),
    hub.keyFor(CONTACT.mailroomCircuitId),
    hub.implementation(),
  ]);
  const writer = getChainWriter();
  const accepted = ServiceConfig.contact.hubImplementations.length > 0 ? ServiceConfig.contact.hubImplementations : CONTACT.hubImplementations;
  const hubOk = accepted.some((a) => a.toLowerCase() === implementation.toLowerCase());
  const mailroomReady = mailroom.opened && !!writer && mailroom.holder.toLowerCase() === writer.sender.toLowerCase();
  const left = Math.max(0, ServiceConfig.contact.dailyCap - sentToday());
  const problems: string[] = [];
  if (!hubOk) problems.push(`the DeWEB Hub runs an implementation we have not accepted (${implementation})`);
  if (!inbox.opened || !inbox.usable) problems.push("the inbox has no usable key yet");
  if (!mailroomReady) problems.push("the mailroom is not ready to send");
  if (left === 0) problems.push("today's message limit is reached: try again tomorrow");
  return { inbox, mailroom, implementation, hubOk, mailroomReady, left, problems };
};

const publicKeyView = (k: KeyInfo) => ({
  container: k.container,
  endpoint: k.endpoint,
  holder: k.holder,
  opened: k.opened,
  usable: k.usable,
  key: k.usable ? k.key : null,
  keyIndex: k.keyIndex,
  version: k.version,
});

/** GET /contact/key: the inbox's public key and addresses, so the browser can seal a message only we can read. */
export class ContactKey {
  constructor(private req: Request, private res: Response) {}

  async execute() {
    try {
      const s = await readSetup();
      return Echo.Passed(this.res, {
        chainId: CONTACT.chainId,
        hub: CONTACT.hub,
        hubImplementation: s.implementation,
        hubImplementationOk: s.hubOk,
        processor: CONTACT.processor,
        cpuIndex: CONTACT.cpuIndex,
        inbox: { circuitId: CONTACT.inboxCircuitId, ...publicKeyView(s.inbox) },
        mailroom: { circuitId: CONTACT.mailroomCircuitId, container: s.mailroom.container, endpoint: s.mailroom.endpoint, ready: s.mailroomReady },
        messagesLeftToday: s.left,
        canSend: s.problems.length === 0,
        problems: s.problems,
      });
    } catch (error) {
      return Echo.Failed(this.res, error as Error);
    }
  }
}

/**
 * POST /contact: delivers a sealed message from the mailroom (#12) to the inbox (#11), paid by the relayer.
 * The relayer cannot read it: it only checks the outside (format, size, sealed) and the spam limits.
 */
export class ContactSend {
  constructor(private req: Request, private res: Response) {}

  async execute() {
    const writer = getChainWriter();
    if (!writer) return this.res.status(503).json({ code: 503, data: { message: "sending is switched off", errors: "no relayer wallet is configured" }, success: false });
    const payload = this.req.body.payload as Hex;
    const outside = checkSealedPayload(hexToBytes(payload));
    if (outside) return Echo.Error(this.res, outside);
    if (chainQueue.length >= MAX_WAITING) return this.res.status(503).json({ code: 503, data: { message: "busy", errors: "the relayer is busy, try again in a minute" }, success: false });

    try {
      const s = await readSetup();
      if (s.problems.length > 0) return Echo.Error(this.res, s.problems);
      countOne(); // counted before sending, so a burst of requests cannot pass the cap while waiting in the queue
      const sent = await chainQueue.run(() => writer.sendMessage(s.inbox.endpoint, payload));
      logger.info("contact message delivered", { tx: sent.hash, inboxIndex: sent.inboxIndex, bytes: (payload.length - 2) / 2 });
      return Echo.Passed(this.res, { message: "your message was delivered", transaction: sent.hash, inboxIndex: sent.inboxIndex });
    } catch (error) {
      return Echo.Error(this.res, "the message could not be delivered: try again", error as Error);
    }
  }
}

/** GET /contact/inbox?start=&limit=: the inbox's encrypted messages, for the owner's inbox page to open. */
export class ContactInbox {
  constructor(private req: Request, private res: Response) {}

  async execute() {
    try {
      const start = Math.max(0, Number.parseInt(String(this.req.query.start ?? "0"), 10) || 0);
      const limit = Math.min(50, Math.max(1, Number.parseInt(String(this.req.query.limit ?? "20"), 10) || 20));
      const hub = getHubReader();
      const inbox = await hub.keyFor(CONTACT.inboxCircuitId);
      const mailroom = await hub.keyFor(CONTACT.mailroomCircuitId);
      const page = await hub.inbox(inbox.endpoint, start, limit);
      return Echo.Passed(this.res, {
        endpoint: inbox.endpoint,
        mailroomEndpoint: mailroom.endpoint,
        count: page.count,
        start,
        items: page.items,
      });
    } catch (error) {
      return Echo.Failed(this.res, error as Error);
    }
  }
}
