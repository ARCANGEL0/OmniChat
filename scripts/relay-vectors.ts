// Writes bridge/tests/vectors.json from the phone's relay code, so the Python Bridge is tested
// against exactly what the phone produces. Run it again whenever src/relay changes.
// Usage: bun scripts/relay-vectors.ts
import { writeFileSync } from 'node:fs';
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { concatBytes, utf8ToBytes } from '@noble/ciphers/utils.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { toBase32 } from '../src/relay/bytes';
import { roomKeys } from '../src/relay/keys';
import { encodeMessage, type RelayMessage } from '../src/relay/messages';
import { pairingCode, typedCode } from '../src/relay/pairing';
import { writeEnvelope } from '../src/relay/wire';

/** Bytes start, start+1, ... so every vector is fixed and easy to rebuild by hand. */
const run = (start: number, length: number) => Uint8Array.from({ length }, (_, i) => (start + i) & 0xff);
const hex = bytesToHex;

const secret32 = run(0, 32);
const secret15 = run(100, 15);

const messages: RelayMessage[] = [
  { t: 'req', id: 7, method: 'POST', path: '/v1/chats?limit=2', headers: { 'content-type': 'application/json' }, body: utf8ToBytes('{"a":1}') },
  { t: 'res', id: 7, status: 204, headers: {} },
  { t: 'status', beeper: 'ok', live: true },
  { t: 'sub' },
  { t: 'event', body: new Uint8Array() },
];

const keys = roomKeys(secret32);
const shared = run(200, 32);
const phonePublic = run(40, 32);
const hostPublic = run(80, 32);
const sessionId = sha256(concatBytes(phonePublic, hostPublic));
const sessionKeys = hkdf(sha256, concatBytes(shared, keys.phoneKey, keys.hostKey), sessionId, utf8ToBytes('omnichat session keys'), 64);

const aeadKey = run(1, 32);
const nonce = run(33, 24);
const aad = utf8ToBytes('omnichat/v2 test');
const plaintext = utf8ToBytes('hello from the phone');

const vectors = {
  base32: [0, 1, 5, 15, 32].map(length => ({ hex: hex(run(7, length)), text: toBase32(run(7, length)) })),
  roomKeys: [secret32, secret15].map(secret => {
    const k = roomKeys(secret);
    return { secret: hex(secret), roomId: k.roomId, authToken: k.authToken, phoneKey: hex(k.phoneKey), hostKey: hex(k.hostKey) };
  }),
  pairing: [secret32, secret15].map(secret => ({ secret: hex(secret), qr: pairingCode(secret), typed: typedCode(secret) })),
  messages: messages.map(message => {
    const { body, ...rest } = message as RelayMessage & { body?: Uint8Array };
    return { message: body ? { ...rest, body: hex(body) } : rest, encoded: hex(encodeMessage(message)) };
  }),
  envelopes: [0, 7, 0xffffffff].map(peer => ({ peer, frame: hex(run(9, 5)), encoded: hex(writeEnvelope(peer, run(9, 5))) })),
  xchacha: {
    key: hex(aeadKey), nonce: hex(nonce), aad: hex(aad), plaintext: hex(plaintext),
    sealed: hex(xchacha20poly1305(aeadKey, nonce, aad).encrypt(plaintext)),
  },
  sessionKeys: {
    secret: hex(secret32), shared: hex(shared), phonePublic: hex(phonePublic), hostPublic: hex(hostPublic),
    sessionId: hex(sessionId), phoneToHost: hex(sessionKeys.subarray(0, 32)), hostToPhone: hex(sessionKeys.subarray(32)),
  },
};

writeFileSync(new URL('../bridge/tests/vectors.json', import.meta.url), JSON.stringify(vectors, null, 2) + '\n');
console.log('Wrote bridge/tests/vectors.json');
