// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createPairingSecret, pairingCode, readPairingCode, typedCode } from '../src/relay/pairing';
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
    const sloppy = typedCode(secret).toLowerCase().replace(/ /g, ' - ');
    expect(readPairingCode(`  ${sloppy}\n`)).toEqual(secret);
  });

  it('rejects codes that are not OmniChat pairing codes', () => {
    expect(() => readPairingCode('https://example.test/pair')).toThrow(/pairing code/i);
    expect(() => readPairingCode('omnichat-pair:v1:ABCDEF')).toThrow(/pairing code/i);
    expect(() => readPairingCode('omnichat-pair:v2:' + 'A'.repeat(52))).toThrow(/pairing code/i);
    expect(() => readPairingCode('1'.repeat(52))).toThrow(/pairing code/i);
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
