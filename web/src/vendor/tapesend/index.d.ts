// Types for the parts of @tapekit/send we use. Ours, not upstream (see PROVENANCE.md).
type Bytes = Uint8Array;

export interface KeyTextInput {
  tokenId: number | bigint | string;
  cpuIndex: number | bigint | string;
  container: string;
  holder: string;
  hub: string;
  chainId?: number;
  keyIndex?: number;
}

export class TapeSendError extends Error {
  code: string;
}

export function keyDerivationText(p: KeyTextInput): string;
export function isDeterministic(signatureA: string | Bytes, signatureB: string | Bytes): boolean;
export function deriveKeyPair(p: KeyTextInput & { signature: string | Bytes }): { secretKey: Bytes; publicKey: Bytes; text: string };
export function fingerprint(publicKey: Bytes): Bytes;

export const MAX_PAYLOAD: number;
export function seal(p: { content: Bytes; recipients: Bytes[]; to: string; from: string; hub: string; ref?: string | Bytes; chainId?: number }): Bytes;
export function parsePayload(payload: Bytes): { kind: "public" | "sealed" };
export function openPayload(p: { payload: Bytes; secretKey?: Bytes; to: string; from: string; hub: string; ref?: string | Bytes; chainId?: number }): {
  kind: "public" | "sealed";
  content: Bytes;
};

export const SUBJECT_MAX: number;
export function encodeContent(m: { subject?: string; body: string; ts?: number }): Bytes;
export function decodeContent(bytes: Bytes):
  | { kind: "message"; subject: string; body: string; ts: number | null; attachments: unknown[]; badAttachments: number }
  | { kind: "unsupported"; value: unknown };
export function displayText(s: string): string;

export function bytesToHex(b: Bytes): string;
export function hexToBytes(hex: string, length?: number): Bytes;
