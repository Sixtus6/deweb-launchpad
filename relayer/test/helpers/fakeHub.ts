import { HubReader, InboxItem, KeyInfo } from "../../src/lib/external/hub";
import { CONTACT, endpointOf } from "../../src/lib/contact/hub";

type Hex = `0x${string}`;

export const INBOX_CONTAINER = "0xc2144d8d0b5127e409793aea2be156dc5ab94845" as Hex;
export const MAILROOM_CONTAINER = "0x90727d06da0d576f79a4e958360097f4358d7428" as Hex;
export const OWNER = "0x4b1c417c9c615dc1123b9adb8143364a17f8a18e" as Hex;
/** The same address fakeWriter sends from. */
export const RELAYER = "0x2ff3a4b08c4ccfa0a26933cfee30c0b12ac49b22" as Hex;

/** A stand-in DeWEB Hub with our two circuits. Options switch individual things off. */
export const fakeHub = (
  opts: { inboxKey?: boolean; mailroomHolder?: Hex; implementation?: Hex; items?: InboxItem[] } = {},
): HubReader => {
  const key = (circuitId: number): KeyInfo =>
    circuitId === CONTACT.inboxCircuitId
      ? {
          container: INBOX_CONTAINER,
          endpoint: endpointOf(INBOX_CONTAINER),
          opened: true,
          holder: OWNER,
          usable: opts.inboxKey ?? true,
          key: (opts.inboxKey ?? true) ? (`0x${"5a".repeat(32)}` as Hex) : (`0x${"0".repeat(64)}` as Hex),
          keyIndex: 0,
          version: (opts.inboxKey ?? true) ? 1 : 0,
        }
      : {
          container: MAILROOM_CONTAINER,
          endpoint: endpointOf(MAILROOM_CONTAINER),
          opened: true,
          holder: opts.mailroomHolder ?? RELAYER,
          usable: false,
          key: `0x${"0".repeat(64)}` as Hex,
          keyIndex: 0,
          version: 0,
        };
  return {
    async keyFor(circuitId) {
      return key(circuitId);
    },
    async implementation() {
      return opts.implementation ?? CONTACT.hubImplementations[0];
    },
    async inbox(_endpoint, start, limit) {
      const all = opts.items ?? [];
      return { count: all.length, items: all.slice(start, start + limit) };
    },
  };
};
