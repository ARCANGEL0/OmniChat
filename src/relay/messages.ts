import { readUint32, writeUint32 } from './bytes';

export type BeeperStatus = 'ok' | 'signed-out' | 'unreachable';

/**
 * What travels inside the encrypted session.
 *
 * - `req`: a Beeper Desktop API call, by path (`/v1/...`). The Bridge adds the Beeper token.
 * - `fetch`: a call to a user-configured endpoint the store build can't reach directly
 *   (custom speech or AI servers, a local Ollama). The Bridge makes it from the computer.
 * - `res`: the answer to either, matched by `id`.
 * - `sub` / `unsub`: start or stop live Beeper events; each arrives as an `event`.
 * - `status`: the Bridge's view of Beeper Desktop, sent after every handshake and on change.
 *   `live` says whether Beeper's live events reach this phone right now.
 */
export type RelayMessage =
  | { t: 'req'; id: number; method: string; path: string; headers?: Record<string, string>; body?: Uint8Array }
  | { t: 'fetch'; id: number; method: string; url: string; headers?: Record<string, string>; body?: Uint8Array }
  | { t: 'res'; id: number; status: number; headers?: Record<string, string>; body?: Uint8Array }
  | { t: 'sub' }
  | { t: 'unsub' }
  | { t: 'event'; body: Uint8Array }
  | { t: 'status'; beeper: BeeperStatus; live?: boolean };

const TYPES = new Set(['req', 'fetch', 'res', 'sub', 'unsub', 'event', 'status']);

export class RelayMessageError extends Error {}

/** header length | JSON header | raw body, so images and audio travel without base64 overhead. */
export function encodeMessage(message: RelayMessage): Uint8Array {
  const { body, ...header } = message as RelayMessage & { body?: Uint8Array };
  const headerBytes = new TextEncoder().encode(JSON.stringify(header));
  const bytes = new Uint8Array(4 + headerBytes.length + (body?.length ?? 0));
  writeUint32(bytes, 0, headerBytes.length);
  bytes.set(headerBytes, 4);
  if (body) bytes.set(body, 4 + headerBytes.length);
  return bytes;
}

export function decodeMessage(bytes: Uint8Array): RelayMessage {
  if (bytes.length < 4) throw new RelayMessageError('Unreadable relay message');
  const headerLength = readUint32(bytes, 0);
  if (4 + headerLength > bytes.length) throw new RelayMessageError('Unreadable relay message');
  let header: { t?: unknown };
  try {
    header = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + headerLength)));
  } catch {
    throw new RelayMessageError('Unreadable relay message');
  }
  if (!header || typeof header.t !== 'string' || !TYPES.has(header.t)) throw new RelayMessageError('Unknown relay message');
  const body = bytes.subarray(4 + headerLength);
  return (body.length || header.t === 'event' ? { ...header, body: body.slice() } : header) as RelayMessage;
}
