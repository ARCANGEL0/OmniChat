// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RelayConnection } from '../src/services/relayConnection';
import { BeeperClient } from '../src/services/beeperClient';
import { BeeperApiError } from '../src/services/beeperErrors';
import { createPairingSecret } from '../src/relay/pairing';
import { roomKeys } from '../src/relay/keys';
import { Session } from '../src/relay/session';
import { decodeMessage, encodeMessage, type BeeperStatus, type RelayMessage } from '../src/relay/messages';
import { readEnvelope, writeEnvelope } from '../src/relay/wire';
import type { BeeperLiveEvent } from '../src/services/beeperTransport';

const HOST_ID = 7;

// An in-memory relay room. The phone side is the real RelayConnection, the Bridge a real host Session replying with answer().
function world(secret = createPairingSecret()) {
  const keys = roomKeys(secret);
  const state = { hostOnline: true, beeper: 'ok' as BeeperStatus, authToken: keys.authToken, sockets: [] as FakeSocket[], subscriptions: 0, paused: false };
  let host = new Session(keys, 'host');
  let answer = (message: Extract<RelayMessage, { t: 'req' | 'fetch' }>): RelayMessage =>
    ({ t: 'res', id: message.id, status: 200, headers: { 'content-type': 'application/json' }, body: new TextEncoder().encode(JSON.stringify({ path: message.t === 'req' ? message.path : message.url, method: message.method })) });

  class FakeSocket {
    binaryType = 'blob';
    readyState = 0;
    onopen?: () => void;
    onmessage?: (event: { data: string | ArrayBuffer }) => void;
    onclose?: () => void;
    sent: (string | Uint8Array)[] = [];
    constructor(readonly url: string) {
      state.sockets.push(this);
      queueMicrotask(() => { this.readyState = 1; this.onopen?.(); });
    }
    deliver(data: string | Uint8Array) {
      queueMicrotask(() => this.onmessage?.({ data: typeof data === 'string' ? data : data.slice().buffer }));
    }
    send(data: string | Uint8Array) {
      this.sent.push(data);
      if (typeof data === 'string') {
        if (data === 'ping') return this.deliver('pong');
        const control = JSON.parse(data);
        if (control.type === 'auth') {
          if (state.paused) { this.deliver(JSON.stringify({ type: 'error', code: 'paused' })); return this.close(); }
          if (control.token !== state.authToken) { this.deliver(JSON.stringify({ type: 'error', code: 'unauthorized' })); return this.close(); }
          this.deliver(JSON.stringify({ type: 'ready', you: 1, peers: state.hostOnline ? [{ id: HOST_ID, role: 'host' }] : [] }));
        }
        return;
      }
      if (!state.hostOnline) return;
      const opened = host.open(readEnvelope(data).frame);
      if (opened.type === 'hello') {
        this.deliver(writeEnvelope(HOST_ID, opened.reply));
        for (const frame of host.seal(encodeMessage({ t: 'status', beeper: state.beeper }))) this.deliver(writeEnvelope(HOST_ID, frame));
      } else if (opened.type === 'data') {
        const message = decodeMessage(opened.body);
        if (message.t === 'req' || message.t === 'fetch') for (const frame of host.seal(encodeMessage(answer(message)))) this.deliver(writeEnvelope(HOST_ID, frame));
        if (message.t === 'sub') {
          state.subscriptions++;
          for (const frame of host.seal(encodeMessage({ t: 'status', beeper: state.beeper, live: true }))) this.deliver(writeEnvelope(HOST_ID, frame));
        }
      }
    }
    close() {
      if (this.readyState === 3) return;
      this.readyState = 3;
      queueMicrotask(() => this.onclose?.());
    }
  }

  return {
    keys, state, FakeSocket,
    answerWith(next: typeof answer) { answer = next; },
    /** Beeper sends a live event; the Bridge passes it to every phone. */
    emit(event: object) {
      const body = new TextEncoder().encode(JSON.stringify(event));
      for (const socket of state.sockets) if (socket.readyState === 1) for (const frame of host.seal(encodeMessage({ t: 'event', body }))) socket.deliver(writeEnvelope(HOST_ID, frame));
    },
    hostLeaves() {
      state.hostOnline = false;
      for (const socket of state.sockets) if (socket.readyState === 1) socket.deliver(JSON.stringify({ type: 'left', peer: HOST_ID }));
    },
    hostJoins() {
      state.hostOnline = true;
      host = new Session(keys, 'host');
      for (const socket of state.sockets) if (socket.readyState === 1) socket.deliver(JSON.stringify({ type: 'joined', peer: { id: HOST_ID, role: 'host' } }));
    },
    connection(options: { hostWaitMs?: number; waitForComputer?: boolean; codeRetryMs?: number } = {}) {
      return new RelayConnection(secret, { origin: 'https://relay.test', WebSocketImpl: FakeSocket as unknown as typeof WebSocket, retryDelay: 5, ...options });
    },
  };
}

const json = async (response: Response) => response.json();
let open: RelayConnection[] = [];
afterEach(() => { open.forEach(connection => connection.close()); open = []; });
function track(connection: RelayConnection) { open.push(connection); connection.connect(); return connection; }

describe('RelayConnection', () => {
  it('joins the room, handshakes with the Bridge and learns the Beeper status', async () => {
    const w = world();
    const relay = track(w.connection());
    await relay.ready();
    expect(relay.state).toBe('ready');
    expect(relay.beeper).toBe('ok');
    expect(w.state.sockets[0].url).toBe(`wss://relay.test/v1/rooms/${w.keys.roomId}?role=phone`);
  });

  it('answers requests as ordinary Responses, with method and body sealed', async () => {
    const w = world();
    const relay = track(w.connection());
    const response = await relay.request('/v1/chats/c1/messages', { method: 'POST', body: '{"text":"hi"}', headers: { 'Content-Type': 'application/json' } });
    expect(response.status).toBe(200);
    expect(await json(response)).toEqual({ path: '/v1/chats/c1/messages', method: 'POST' });
  });

  it('drives BeeperClient through the Bridge', async () => {
    const w = world();
    w.answerWith(message => ({ t: 'res', id: message.id, status: 200, body: new TextEncoder().encode('{"items":[{"accountID":"wa","network":"WhatsApp"}]}') }));
    const relay = track(w.connection());
    const client = new BeeperClient({ baseUrl: 'https://relay.test/beeper', token: 'relay', transport: relay });
    expect((await client.listAccounts())[0].network).toBe('WhatsApp');
  });

  it('handles empty answers such as 204', async () => {
    const w = world();
    w.answerWith(message => ({ t: 'res', id: message.id, status: 204 }));
    const relay = track(w.connection());
    expect((await relay.request('/v1/chats/c1/read', { method: 'POST' })).status).toBe(204);
  });

  it('says when the computer is offline instead of hanging', async () => {
    const w = world();
    w.state.hostOnline = false;
    const relay = track(w.connection({ hostWaitMs: 30 }));
    await vi.waitFor(() => expect(relay.state).toBe('waiting'));
    await expect(relay.request('/v1/accounts')).rejects.toMatchObject({ kind: 'offline', message: expect.stringMatching(/computer/i) });
  });

  it('says when Beeper Desktop is signed out on the Bridge', async () => {
    const w = world();
    w.state.beeper = 'signed-out';
    const relay = track(w.connection());
    await relay.ready();
    await expect(relay.request('/v1/accounts')).rejects.toBeInstanceOf(BeeperApiError);
    await expect(relay.request('/v1/accounts')).rejects.toMatchObject({ kind: 'offline', message: 'Sign in to Beeper in OmniChat Bridge on your computer.' });
  });

  it('picks up again when the Bridge comes back', async () => {
    const w = world();
    const relay = track(w.connection());
    await relay.ready();
    w.hostLeaves();
    await vi.waitFor(() => expect(relay.state).toBe('waiting'));
    w.hostJoins();
    await relay.ready();
    expect((await relay.request('/v1/info')).status).toBe(200);
  });

  it('asks the Bridge for live events once ready and passes them on', async () => {
    const w = world();
    const relay = track(w.connection());
    const events: BeeperLiveEvent[] = [];
    relay.onEvent(event => events.push(event));
    await relay.ready();
    await vi.waitFor(() => expect(w.state.subscriptions).toBe(1));
    expect(relay.live).toBe(true);
    w.emit({ type: 'message.upserted' });
    w.emit({ type: 'message.upserted', seq: 3, ts: 1, chatID: 'c1', ids: ['m1'] });
    await vi.waitFor(() => expect(events).toEqual([{ type: 'message.upserted', seq: 3, ts: 1, chatID: 'c1', ids: ['m1'] }]));
  });

  it('stops counting on live events when the Bridge leaves, and asks again when it is back', async () => {
    const w = world();
    const relay = track(w.connection());
    await relay.ready();
    await vi.waitFor(() => expect(w.state.subscriptions).toBe(1));
    w.hostLeaves();
    await vi.waitFor(() => expect(relay.live).toBe(false));
    w.hostJoins();
    await relay.ready();
    await vi.waitFor(() => expect(w.state.subscriptions).toBe(2));
    expect(relay.live).toBe(true);
  });

  it('says the relay is paused, and comes back by itself once it is resumed', async () => {
    const w = world();
    w.state.paused = true;
    const relay = track(w.connection({ hostWaitMs: 30 }));
    await vi.waitFor(() => expect(relay.state).toBe('paused'));
    await expect(relay.request('/v1/accounts')).rejects.toMatchObject({ kind: 'offline', message: expect.stringMatching(/paused/i) });
    w.state.paused = false;
    await vi.waitFor(() => expect(relay.state).toBe('ready'));
    await relay.ready();
    expect(relay.state).toBe('ready');
  });

  it('stops and reports when the relay rejects the pairing', async () => {
    const w = world();
    w.state.authToken = 'something-else';
    const relay = track(w.connection());
    await vi.waitFor(() => expect(relay.state).toBe('unpaired'));
    expect(w.state.sockets).toHaveLength(1);
  });

  it('waits for a computer that has not paired yet', async () => {
    const w = world();
    // Pairing by code: the room doesn't exist until the computer types the code in.
    w.state.authToken = 'not-yet';
    const relay = track(w.connection({ waitForComputer: true, codeRetryMs: 10 }));
    await vi.waitFor(() => expect(relay.state).toBe('waiting'));
    w.state.authToken = w.keys.authToken;
    await relay.waitUntilReady();
    expect(relay.state).toBe('ready');
  });

  it('treats unauthorized as unpaired once paired', async () => {
    const w = world();
    const relay = track(w.connection({ waitForComputer: true, codeRetryMs: 10 }));
    await relay.waitUntilReady();
    w.state.authToken = 'paired-again-elsewhere';
    w.state.sockets.at(-1)!.close();
    await vi.waitFor(() => expect(relay.state).toBe('unpaired'));
    await expect(relay.request('/v1/info')).rejects.toMatchObject({ message: 'This phone is no longer paired with your computer. Pair it again in OmniChat Bridge.' });
  });

  it('stops waiting when cancelled', async () => {
    const w = world();
    w.state.authToken = 'not-yet';
    const relay = track(w.connection({ waitForComputer: true, codeRetryMs: 10 }));
    const cancel = new AbortController();
    const waiting = relay.waitUntilReady(cancel.signal);
    await vi.waitFor(() => expect(relay.state).toBe('waiting'));
    cancel.abort();
    await expect(waiting).rejects.toMatchObject({ name: 'AbortError' });
    relay.close();
    const sockets = w.state.sockets.length;
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(w.state.sockets).toHaveLength(sockets);
  });

  it('calls custom endpoints through the Bridge', async () => {
    const w = world();
    const relay = track(w.connection());
    const response = await relay.fetchRemote('http://localhost:11434/v1/models', { method: 'GET' });
    expect(await json(response)).toEqual({ path: 'http://localhost:11434/v1/models', method: 'GET' });
  });
});
