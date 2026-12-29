import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { concatBytes, randomBytes, utf8ToBytes } from '@noble/ciphers/utils.js';
import { x25519 } from '@noble/curves/ed25519.js';
import { hkdf } from '@noble/hashes/hkdf.js';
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

const VERSION = 2;
const HELLO = 0;
const WHOLE = 1;
const PART = 2;
const NONCE = 24;
const NO_SESSION = new Uint8Array(32);
const CONTEXT = utf8ToBytes('omnichat/v2');
const SESSION_KEYS = utf8ToBytes('omnichat session keys');

/**
 * One end of the encrypted channel between the phone and the Bridge.
 *
 * Frame: version | kind | 24-byte nonce | XChaCha20-Poly1305(seq | content)
 *
 * Each connection starts with a hello each way carrying a fresh X25519 public key, sealed with the
 * pairing keys so only the paired phone and computer can make one. The session keys come from the
 * shared secret of those two keys mixed with the pairing keys, and are forgotten when the connection
 * ends: someone who recorded the traffic can't read it later, even with the pairing secret.
 * Each direction has its own key and seq must keep rising, so the relay can't reflect, replay or
 * reorder frames, and frames from an older connection won't open in the new one.
 */
export class Session {
  ready = false;
  private readonly pairingSendKey: Uint8Array;
  private readonly pairingReceiveKey: Uint8Array;
  private sendKey?: Uint8Array;
  private receiveKey?: Uint8Array;
  private sessionId: Uint8Array = NO_SESSION;
  private sendSeq = 0;
  private receiveSeq = 0;
  /** The phone's half of the key exchange, kept only until the Bridge answers. */
  private ownSecret?: Uint8Array;
  private nextMessageId = 1;
  private parts = new Map<number, { count: number; size: number; received: Map<number, Uint8Array> }>();

  constructor(private readonly keys: RoomKeys, private readonly role: Role) {
    this.pairingSendKey = role === 'phone' ? keys.phoneKey : keys.hostKey;
    this.pairingReceiveKey = role === 'phone' ? keys.hostKey : keys.phoneKey;
  }

  /** Phone only: begins a handshake. Call it on connect and whenever the Bridge comes back online. */
  start(): Uint8Array {
    if (this.role !== 'phone') throw new Error('Only the phone starts a session');
    this.ready = false;
    this.ownSecret = x25519.utils.randomSecretKey();
    return this.sealFrame(HELLO, 0, x25519.getPublicKey(this.ownSecret), NO_SESSION);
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

  private receiveHello(theirPublic: Uint8Array): Opened {
    if (theirPublic.length !== 32) throw new Error('Unreadable hello');
    if (this.role === 'host') {
      const ownSecret = x25519.utils.randomSecretKey();
      const ownPublic = x25519.getPublicKey(ownSecret);
      this.begin(theirPublic, ownPublic, x25519.getSharedSecret(ownSecret, theirPublic));
      return { type: 'hello', reply: this.sealFrame(HELLO, 0, ownPublic, NO_SESSION) };
    }
    // A hello we didn't ask for is either stale or replayed by the relay.
    if (!this.ownSecret) return { type: 'ignored' };
    this.begin(x25519.getPublicKey(this.ownSecret), theirPublic, x25519.getSharedSecret(this.ownSecret, theirPublic));
    this.ownSecret = undefined;
    return { type: 'ready' };
  }

  private begin(phonePublic: Uint8Array, hostPublic: Uint8Array, shared: Uint8Array): void {
    const sessionId = sha256(concatBytes(phonePublic, hostPublic));
    // The pairing keys stay in the mix, so this is never weaker than the pairing alone.
    const keys = hkdf(sha256, concatBytes(shared, this.keys.phoneKey, this.keys.hostKey), sessionId, SESSION_KEYS, 64);
    shared.fill(0);
    const phoneToHost = keys.subarray(0, 32);
    const hostToPhone = keys.subarray(32);
    this.sendKey = this.role === 'phone' ? phoneToHost : hostToPhone;
    this.receiveKey = this.role === 'phone' ? hostToPhone : phoneToHost;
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
    const key = kind === HELLO ? this.pairingSendKey : this.sendKey!;
    const sealed = xchacha20poly1305(key, nonce, this.aad(head, this.role, sessionId)).encrypt(plaintext);
    return concatBytes(head, nonce, sealed);
  }

  private openFrame(frame: Uint8Array, sessionId: Uint8Array): { seq: number; content: Uint8Array } {
    const head = frame.subarray(0, 2);
    const nonce = frame.subarray(2, 2 + NONCE);
    const sender: Role = this.role === 'phone' ? 'host' : 'phone';
    const key = head[1] === HELLO ? this.pairingReceiveKey : this.receiveKey;
    if (!key) throw new Error('Session is not ready');
    const plaintext = xchacha20poly1305(key, nonce, this.aad(head, sender, sessionId)).decrypt(frame.subarray(2 + NONCE));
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
