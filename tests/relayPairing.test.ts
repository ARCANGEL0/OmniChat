// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createCodeSecret, createPairingSecret, PairingCodeError, pairingCode, readPairingCode, typedCode } from '../src/relay/pairing';
import { toBase32 } from '../src/relay/bytes';
import { roomKeys } from '../src/relay/keys';

describe('pairing codes', () => {
  it('round-trips the secret through the QR code and the typed code', () => {
    const secret = createPairingSecret();
    expect(secret).toHaveLength(32);
    expect(pairingCode(secret)).toMatch(/^omnichat-pair:v1:[A-Z2-7]{52}$/);
    expect(readPairingCode(pairingCode(secret))).toEqual(secret);
    expect(readPairingCode(typedCode(secret))).toEqual(secret);
  });

  it('reads a typed code with lowercase letters, spaces and dashes', () => {
    const secret = createPairingSecret();
    const sloppy = typedCode(secret).toLowerCase().replace(/-/g, ' - ');
    expect(readPairingCode(`  ${sloppy}\n`)).toEqual(secret);
  });

  it('rejects codes that are not OmniChat pairing codes', () => {
    expect(() => readPairingCode('https://example.test/pair')).toThrow(/pairing code/i);
    expect(() => readPairingCode('omnichat-pair:v1:ABCDEF')).toThrow(/pairing code/i);
    expect(() => readPairingCode('omnichat-pair:v2:' + 'A'.repeat(52))).toThrow(/pairing code/i);
    expect(() => readPairingCode('1'.repeat(52))).toThrow(/pairing code/i);
  });
});

describe('codes typed on the computer', () => {
  it('makes 24-character codes for typing', () => {
    expect(typedCode(createCodeSecret())).toMatch(/^([A-Z2-7]{4}-){5}[A-Z2-7]{4}$/);
  });

  it('reads a typed code back, forgiving case and separators', () => {
    const secret = createCodeSecret();
    expect(readPairingCode(typedCode(secret).toLowerCase().replace(/-/g, ' '))).toEqual(secret);
  });

  it('still reads 32-byte QR codes', () => {
    expect(readPairingCode(pairingCode(createPairingSecret()))).toHaveLength(32);
  });

  it('rejects other lengths', () => {
    expect(() => readPairingCode(toBase32(new Uint8Array(20)))).toThrow(PairingCodeError);
  });
});

describe('room keys', () => {
  it('derives the same room from the same secret, and a different one from another', () => {
    const secret = createPairingSecret();
    const a = roomKeys(secret);
    const b = roomKeys(new Uint8Array(secret));
    expect(a).toEqual(b);
    expect(a.roomId).toMatch(/^[0-9a-f]{32}$/);
    expect(a.authToken).toMatch(/^[0-9a-f]{64}$/);
    expect(roomKeys(createPairingSecret()).roomId).not.toBe(a.roomId);
  });

  it('uses a separate key for each direction', () => {
    const keys = roomKeys(createPairingSecret());
    expect(keys.phoneKey).toHaveLength(32);
    expect(keys.hostKey).toHaveLength(32);
    expect(keys.phoneKey).not.toEqual(keys.hostKey);
  });
});
