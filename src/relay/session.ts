import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { concatBytes, randomBytes, utf8ToBytes } from '@noble/ciphers/utils.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { readUint16, readUint32, writeUint16, writeUint32 } from './bytes';
import type { RoomKeys } from './keys';

export type Role = 'phone' | 'host';

export type Opened =
  | { type: 'hello'; reply: Uint8Array }
  | { type: 'ready' }
  | { type: 'data'; body: Uint8Array }
  | { type: 'pending' }
  | { type: 'ignored' };

/** Bodies above this are split, so no relay frame gets near WebSocket size limits. */
export const PART_SIZE = 256 * 1024;
const MAX_MESSAGE = 32 * 1024 * 1024;
const MAX_PENDING_MESSAGES = 8;

const VERSION = 1;
const HELLO = 0;
const WHOLE = 1;
const PART = 2;
const NONCE = 24;
const NO_SESSION = new Uint8Array(32);
const CONTEXT = utf8ToBytes('omnichat/v1');

/**
 * One end of an encrypted conversation between the phone and the Bridge.
 *
 * Frame layout: version | kind | 24-byte nonce | XChaCha20-Poly1305(seq | content).
 * The phone opens every connection with a hello carrying a fresh nonce and the Bridge
 * answers with its own; the session id is the hash of both. Frames carry a sequence
 * number that must keep rising, so the relay can't replay, reorder or reflect frames,
 * and frames from an older connection fail to open in the new one.
 */
export class Session {
  ready = false;
  private readonly sendKey: Uint8Array;
  private readonly receiveKey: Uint8Array;
  private sessionId: Uint8Array = NO_SESSION;
  private sendSeq = 0;
  private receiveSeq = 0;
  private helloNonce?: Uint8Array;
  private nextMessageId = 1;
  private parts = new Map<number, { count: number; size: number; received: Map<number, Uint8Array> }>();

  constructor(keys: RoomKeys, private readonly role: Role) {
    this.sendKey = role === 'phone' ? keys.phoneKey : keys.hostKey;
    this.receiveKey = role === 'phone' ? keys.hostKey : keys.phoneKey;
  }

  /** Phone only: begins a handshake. Call it on connect and whenever the Bridge comes back online. */
  start(): Uint8Array {
    if (this.role !== 'phone') throw new Error('Only the phone starts a session');
    this.ready = false;
    this.helloNonce = randomBytes(32);
    return this.sealFrame(HELLO, 0, this.helloNonce, NO_SESSION);
  }

  seal(body: Uint8Array, partSize = PART_SIZE): Uint8Array[] {
    if (!this.ready) throw new Error('Session is not ready');
    if (body.length <= partSize) return [this.sealFrame(WHOLE, ++this.sendSeq, body, this.sessionId)];
    const id = this.nextMessageId++;
    const count = Math.ceil(body.length / partSize);
    return Array.from({ length: count }, (_, index) => {
      const header = new Uint8Array(8);
      writeUint32(header, 0, id);
      writeUint16(header, 4, index);
      writeUint16(header, 6, count);
      const content = concatBytes(header, body.subarray(index * partSize, (index + 1) * partSize));
      return this.sealFrame(PART, ++this.sendSeq, content, this.sessionId);
    });
  }

  open(frame: Uint8Array): Opened {
    if (frame.length < 2 + NONCE + 16 || frame[0] !== VERSION) throw new Error('Unreadable frame');
    const kind = frame[1];
    if (kind === HELLO) return this.receiveHello(this.openFrame(frame, NO_SESSION).content);

    const { seq, content } = this.openFrame(frame, this.sessionId);
    if (!this.ready) throw new Error('Session is not ready');
    if (seq <= this.receiveSeq) throw new Error('Replayed frame');
    this.receiveSeq = seq;
    if (kind === WHOLE) return { type: 'data', body: content };
    if (kind === PART) return this.receivePart(content);
    throw new Error('Unknown frame kind');
  }

  private receiveHello(theirNonce: Uint8Array): Opened {
    if (theirNonce.length !== 32) throw new Error('Unreadable hello');
    if (this.role === 'host') {
      const ourNonce = randomBytes(32);
      this.begin(sha256(concatBytes(theirNonce, ourNonce)));
      return { type: 'hello', reply: this.sealFrame(HELLO, 0, ourNonce, NO_SESSION) };
    }
    // A hello we didn't ask for is either stale or replayed by the relay.
    if (!this.helloNonce) return { type: 'ignored' };
    this.begin(sha256(concatBytes(this.helloNonce, theirNonce)));
    this.helloNonce = undefined;
    return { type: 'ready' };
  }

  private begin(sessionId: Uint8Array): void {
    this.sessionId = sessionId;
    this.sendSeq = 0;
    this.receiveSeq = 0;
    this.parts.clear();
    this.ready = true;
  }

  private receivePart(content: Uint8Array): Opened {
    if (content.length < 8) throw new Error('Unreadable part');
    const id = readUint32(content, 0);
    const index = readUint16(content, 4);
    const count = readUint16(content, 6);
    if (count < 2 || index >= count) throw new Error('Unreadable part');

    let message = this.parts.get(id);
    if (!message) {
      if (this.parts.size >= MAX_PENDING_MESSAGES) this.parts.delete(this.parts.keys().next().value!);
      message = { count, size: 0, received: new Map() };
      this.parts.set(id, message);
    }
    if (message.count !== count) throw new Error('Unreadable part');
    const data = content.subarray(8);
    if (!message.received.has(index)) message.size += data.length;
    if (message.size > MAX_MESSAGE) {
      this.parts.delete(id);
      throw new Error('Message too large');
    }
    message.received.set(index, data);
    if (message.received.size < count) return { type: 'pending' };

    this.parts.delete(id);
    return { type: 'data', body: concatBytes(...Array.from({ length: count }, (_, i) => message!.received.get(i)!)) };
  }

  private sealFrame(kind: number, seq: number, content: Uint8Array, sessionId: Uint8Array): Uint8Array {
    const head = Uint8Array.of(VERSION, kind);
    const nonce = randomBytes(NONCE);
    const plaintext = concatBytes(seqBytes(seq), content);
    const sealed = xchacha20poly1305(this.sendKey, nonce, this.aad(head, this.role, sessionId)).encrypt(plaintext);
    return concatBytes(head, nonce, sealed);
  }

  private openFrame(frame: Uint8Array, sessionId: Uint8Array): { seq: number; content: Uint8Array } {
    const head = frame.subarray(0, 2);
    const nonce = frame.subarray(2, 2 + NONCE);
    const sender: Role = this.role === 'phone' ? 'host' : 'phone';
    const plaintext = xchacha20poly1305(this.receiveKey, nonce, this.aad(head, sender, sessionId)).decrypt(frame.subarray(2 + NONCE));
    return { seq: readUint32(plaintext, 0) * 2 ** 32 + readUint32(plaintext, 4), content: plaintext.subarray(8) };
  }

  private aad(head: Uint8Array, sender: Role, sessionId: Uint8Array): Uint8Array {
    return concatBytes(CONTEXT, head, Uint8Array.of(sender === 'phone' ? 0 : 1), sessionId);
  }
}

function seqBytes(seq: number): Uint8Array {
  const bytes = new Uint8Array(8);
  writeUint32(bytes, 0, Math.floor(seq / 2 ** 32));
  writeUint32(bytes, 4, seq >>> 0);
  return bytes;
}
