// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { decodeMessage, encodeMessage, type RelayMessage } from '../src/relay/messages';
import { readEnvelope, writeEnvelope, parseControl } from '../src/relay/wire';

describe('relay messages', () => {
  it('round-trips a request with a binary body', () => {
    const body = new Uint8Array([0, 255, 10, 13, 128]);
    const request: RelayMessage = { t: 'req', id: 7, method: 'POST', path: '/v1/assets/upload/base64', headers: { 'Content-Type': 'application/json' }, body };
    expect(decodeMessage(encodeMessage(request))).toEqual(request);
  });

  it('round-trips messages without a body', () => {
    for (const message of [{ t: 'sub' }, { t: 'status', beeper: 'signed-out' }, { t: 'res', id: 1, status: 204 }] as RelayMessage[]) {
      expect(decodeMessage(encodeMessage(message))).toEqual(message);
    }
  });

  it('rejects bytes that are not a message', () => {
    expect(() => decodeMessage(new Uint8Array([0, 0, 0, 99, 1]))).toThrow(/message/i);
    expect(() => decodeMessage(encodeMessage({ t: 'sub' }).slice(0, 3))).toThrow(/message/i);
  });
});

describe('relay wire format', () => {
  it('prefixes data frames with the peer they are for', () => {
    const frame = new Uint8Array([1, 2, 3]);
    expect(readEnvelope(writeEnvelope(4_000_000_001, frame))).toEqual({ peer: 4_000_000_001, frame });
  });

  it('parses control messages and refuses anything else', () => {
    expect(parseControl('{"type":"joined","peer":{"id":3,"role":"host"}}')).toEqual({ type: 'joined', peer: { id: 3, role: 'host' } });
    expect(parseControl('{"type":"nope"}')).toBeUndefined();
    expect(parseControl('not json')).toBeUndefined();
  });
});
