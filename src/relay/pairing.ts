import { randomBytes } from '@noble/ciphers/utils.js';
import { fromBase32, toBase32 } from './bytes';

/** The version in the prefix lets a later Bridge change the code format without confusing older apps. */
const PREFIX = 'omnichat-pair:v1:';
const SECRET_LENGTH = 32;

export class PairingCodeError extends Error {}

/** The Bridge makes this once; the phone gets it from the QR code. It never goes through the relay. */
export function createPairingSecret(): Uint8Array {
  return randomBytes(SECRET_LENGTH);
}

/** What the QR code holds. */
export function pairingCode(secret: Uint8Array): string {
  return PREFIX + toBase32(secret);
}

/** The same secret for typing by hand, in groups of four. */
export function typedCode(secret: Uint8Array): string {
  return toBase32(secret).match(/.{1,4}/g)!.join(' ');
}

/** Accepts a scanned QR code or a typed code, forgiving case, spaces and dashes. */
export function readPairingCode(text: string): Uint8Array {
  let code = text.trim();
  if (code.toLowerCase().startsWith('omnichat-pair:')) {
    if (!code.startsWith(PREFIX)) throw new PairingCodeError('This pairing code needs a newer version of OmniChat');
    code = code.slice(PREFIX.length);
  }
  const secret = fromBase32(code.replace(/[\s-]/g, '').toUpperCase());
  if (!secret || secret.length !== SECRET_LENGTH) throw new PairingCodeError('That is not an OmniChat pairing code');
  return secret;
}
