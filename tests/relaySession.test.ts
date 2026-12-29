// @vitest-environment node
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { concatBytes, utf8ToBytes } from '@noble/ciphers/utils.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { describe, expect, it } from 'vitest';
import { createPairingSecret } from '../src/relay/pairing';
import { roomKeys } from '../src/relay/keys';
import { Session } from '../src/relay/session';

function pair() {
  const keys = roomKeys(createPairingSecret());
  const phone = new Session(keys, 'phone');
  const host = new Session(keys, 'host');
  const hello = host.open(phone.start());
  if (hello.type !== 'hello') throw new Error(`expected hello, got ${hello.type}`);
  expect(phone.open(hello.reply)).toEqual({ type: 'ready' });
  return { keys, phone, host };
}

const text = (body: Uint8Array) => new TextDecoder().decode(body);
const bytes = (value: string) => new TextEncoder().encode(value);

describe('relay session', () => {
  it('handshakes and carries data both ways', () => {
    const { phone, host } = pair();
    expect(phone.ready && host.ready).toBe(true);
    const [toHost] = phone.seal(bytes('list chats'));
    expect(text((host.open(toHost) as { body: Uint8Array }).body)).toBe('list chats');
    const [toPhone] = host.seal(bytes('here they are'));
    expect(text((phone.open(toPhone) as { body: Uint8Array }).body)).toBe('here they are');
  });

  it('keeps recorded traffic private even if the pairing secret leaks later', () => {
    const keys = roomKeys(createPairingSecret());
    const phone = new Session(keys, 'phone');
    const host = new Session(keys, 'host');
    const phoneHello = phone.start();
    const answer = host.open(phoneHello);
    if (answer.type !== 'hello') throw new Error('expected hello');
    phone.open(answer.reply);
    const [recorded] = phone.seal(bytes('a private message'));

    // With the pairing secret and a recording, both hellos open and the session id can be rebuilt.
    // Under the old protocol the pairing key then opened the data too; now the data key is gone.
    const unseal = (frame: Uint8Array, key: Uint8Array, sender: number, sessionId: Uint8Array) =>
      xchacha20poly1305(key, frame.subarray(2, 26), concatBytes(utf8ToBytes('omnichat/v2'), frame.subarray(0, 2), Uint8Array.of(sender), sessionId)).decrypt(frame.subarray(26));
    const noSession = new Uint8Array(32);
    const phonePublic = unseal(phoneHello, keys.phoneKey, 0, noSession).subarray(8);
    const hostPublic = unseal(answer.reply, keys.hostKey, 1, noSession).subarray(8);
    const sessionId = sha256(concatBytes(phonePublic, hostPublic));
    expect(() => unseal(recorded, keys.phoneKey, 0, sessionId)).toThrow();
    expect(text((host.open(recorded) as { body: Uint8Array }).body)).toBe('a private message');
  });

  it('agrees on new keys for every connection', () => {
    const { keys, phone, host } = pair();
    const [first] = phone.seal(bytes('hello'));
    const again = new Session(keys, 'host');
    const answer = again.open(phone.start());
    if (answer.type !== 'hello') throw new Error('expected hello');
    phone.open(answer.reply);
    expect(() => again.open(first)).toThrow();
    expect(() => host.open(phone.seal(bytes('hello'))[0])).toThrow();
  });

  it('refuses to seal before the handshake', () => {
    const keys = roomKeys(createPairingSecret());
    expect(() => new Session(keys, 'phone').seal(bytes('too early'))).toThrow(/not ready/i);
  });

  it('rejects a frame that was changed in transit', () => {
    const { phone, host } = pair();
    const [frame] = phone.seal(bytes('hello'));
    frame[frame.length - 1] ^= 1;
    expect(() => host.open(frame)).toThrow();
  });

  it('rejects a replayed frame', () => {
    const { phone, host } = pair();
    const [frame] = phone.seal(bytes('once'));
    host.open(frame);
    expect(() => host.open(frame)).toThrow(/replay/i);
  });

  it('rejects a frame reflected back to its sender', () => {
    const { phone } = pair();
    const [frame] = phone.seal(bytes('mine'));
    expect(() => phone.open(frame)).toThrow();
  });

  it('rejects frames from an earlier session after a new handshake', () => {
    const { phone, host } = pair();
    const [old] = phone.seal(bytes('from the first session'));
    const hello = host.open(phone.start());
    if (hello.type !== 'hello') throw new Error('expected hello');
    phone.open(hello.reply);
    expect(() => host.open(old)).toThrow();
    const [fresh] = phone.seal(bytes('from the second session'));
    expect(text((host.open(fresh) as { body: Uint8Array }).body)).toBe('from the second session');
  });

  it('rejects a frame sealed for another room', () => {
    const { phone } = pair();
    const stranger = pair();
    const [frame] = phone.seal(bytes('wrong room'));
    expect(() => stranger.host.open(frame)).toThrow();
  });

  it('ignores a host hello it did not ask for', () => {
    const { keys, phone } = pair();
    const otherPhone = new Session(keys, 'phone');
    const otherHost = new Session(keys, 'host');
    const hello = otherHost.open(otherPhone.start());
    if (hello.type !== 'hello') throw new Error('expected hello');
    expect(phone.open(hello.reply)).toEqual({ type: 'ignored' });
  });

  it('splits large bodies into parts and puts them back together', () => {
    const { phone, host } = pair();
    const body = new Uint8Array(700_000).map((_, i) => i % 251);
    const frames = host.seal(body, 256 * 1024);
    expect(frames.length).toBe(3);
    const results = frames.map(frame => phone.open(frame));
    expect(results.slice(0, 2)).toEqual([{ type: 'pending' }, { type: 'pending' }]);
    expect((results[2] as { body: Uint8Array }).body).toEqual(body);
  });
});
