import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';

export interface RoomKeys {
  /** Where both ends meet on the relay. Public to the relay, useless without the keys. */
  roomId: string;
  /** Proves to the relay that a socket belongs to this room. The relay stores only its hash. */
  authToken: string;
  phoneKey: Uint8Array;
  hostKey: Uint8Array;
}

const SALT = utf8ToBytes('omnichat-relay-v1');

/** Everything both ends need comes from the pairing secret, so the QR code is the only thing to share. */
export function roomKeys(secret: Uint8Array): RoomKeys {
  const derive = (purpose: string, length: number) => hkdf(sha256, secret, SALT, utf8ToBytes(purpose), length);
  return {
    roomId: bytesToHex(derive('room id', 16)),
    authToken: bytesToHex(derive('room auth', 32)),
    phoneKey: derive('phone to host', 32),
    hostKey: derive('host to phone', 32),
  };
}
