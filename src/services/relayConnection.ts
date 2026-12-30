import { roomKeys, type RoomKeys } from '../relay/keys';
import { decodeMessage, encodeMessage, type BeeperStatus, type RelayMessage } from '../relay/messages';
import { RELAY_ORIGIN } from '../relay/origin';
import { Session } from '../relay/session';
import { parseControl, readEnvelope, roomUrl, writeEnvelope } from '../relay/wire';
import { BeeperApiError } from './beeperErrors';
import type { BeeperLiveEvent, BeeperTransport } from './beeperTransport';

/**
 * - `connecting`: reaching the relay, or shaking hands with the Bridge.
 * - `waiting`: in the room, but the Bridge on the computer isn't there.
 * - `ready`: requests go through.
 * - `unpaired`: the relay turned the pairing down; the user has to scan a new code.
 * - `paused`: the relay's operator paused it; it keeps retrying until the relay is back.
 */
export type RelayState = 'connecting' | 'waiting' | 'ready' | 'unpaired' | 'paused' | 'closed';

interface Options {
  origin?: string;
  WebSocketImpl?: typeof WebSocket;
  /** First reconnect delay; it doubles up to 30 seconds. */
  retryDelay?: number;
  /** How long a request waits for the computer before giving up. */
  hostWaitMs?: number;
  /**
   * Pairing by code: the room only exists once the computer has typed the code in, so until the first
   * handshake `unauthorized` means "not here yet" and the phone tries again every `codeRetryMs`.
   */
  waitForComputer?: boolean;
  codeRetryMs?: number;
}

type Answer = Extract<RelayMessage, { t: 'res' }>;
type Outgoing = Omit<Extract<RelayMessage, { t: 'req' }>, 'id'> | Omit<Extract<RelayMessage, { t: 'fetch' }>, 'id'>;

/** The browser can't send WebSocket pings, so this text ping is answered by the relay without waking the room. */
const PING_EVERY = 45_000;

/** OmniChat's side of the relay: talks to the Bridge on the user's computer as if it were Beeper Desktop. */
export class RelayConnection implements BeeperTransport {
  state: RelayState = 'closed';
  beeper?: BeeperStatus;
  /** Beeper's live events are coming through, so the app can poll slowly. */
  live = false;
  private readonly keys: RoomKeys;
  private session: Session;
  private handshaken = false;
  /** Set by the first handshake; from then on `unauthorized` really means unpaired. */
  private paired = false;
  private ws?: WebSocket;
  private attempts = 0;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private pingTimer?: ReturnType<typeof setInterval>;
  private nextId = 1;
  private pending = new Map<number, { resolve(answer: Answer): void; reject(error: Error): void }>();
  private waiters = new Set<{ resolve(): void; reject(error: Error): void }>();
  private listeners = new Set<() => void>();
  private eventListeners = new Set<(event: BeeperLiveEvent) => void>();

  constructor(secret: Uint8Array, private readonly options: Options = {}) {
    this.keys = roomKeys(secret);
    this.session = new Session(this.keys, 'phone');
  }

  connect(): void {
    if (this.state !== 'closed') return;
    this.open();
  }

  close(): void {
    this.setState('closed');
    clearTimeout(this.retryTimer);
    this.dropSocket();
    this.failAll(offline('OmniChat disconnected from your computer.'));
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  onEvent(listener: (event: BeeperLiveEvent) => void): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  /** Resolves once the Bridge has answered; rejects with a plain explanation if it doesn't in time. */
  ready(): Promise<void> {
    if (this.state === 'ready') return Promise.resolve();
    if (this.state === 'unpaired') return Promise.reject(this.unavailable());
    return new Promise((resolve, reject) => {
      const waiter = {
        resolve: () => { clearTimeout(timer); resolve(); },
        reject: (error: Error) => { clearTimeout(timer); reject(error); },
      };
      const timer = setTimeout(() => {
        this.waiters.delete(waiter);
        reject(this.unavailable());
      }, this.options.hostWaitMs ?? 10_000);
      this.waiters.add(waiter);
    });
  }

  /** Resolves once the Bridge has answered, however long that takes; for pairing, where the user is typing. */
  waitUntilReady(signal?: AbortSignal): Promise<void> {
    if (this.state === 'ready') return Promise.resolve();
    return new Promise((resolve, reject) => {
      const aborted = () => reject(new DOMException('Aborted', 'AbortError'));
      if (signal?.aborted) return aborted();
      const stop = this.onChange(() => {
        if (this.state === 'ready') {
          stop();
          resolve();
        } else if (this.state === 'closed') {
          stop();
          reject(offline('OmniChat disconnected from your computer.'));
        }
      });
      signal?.addEventListener('abort', () => { stop(); aborted(); }, { once: true });
    });
  }

  request(path: string, init: RequestInit = {}): Promise<Response> {
    return this.call(init, encoded => ({ t: 'req', path, ...encoded }));
  }

  /** A user-configured endpoint the store build can't call directly, fetched by the Bridge. */
  fetchRemote(url: string, init: RequestInit = {}): Promise<Response> {
    return this.call(init, encoded => ({ t: 'fetch', url, ...encoded }));
  }

  private async call(init: RequestInit, build: (encoded: Awaited<ReturnType<typeof encodeRequest>>) => Outgoing): Promise<Response> {
    const message = build(await encodeRequest(init));
    await this.ready();
    if (message.t === 'req' && this.beeper === 'signed-out') throw offline('Sign in to Beeper Desktop on the OmniChat Bridge page on your computer.');
    if (message.t === 'req' && this.beeper === 'unreachable') throw beeperNotRunning();

    const id = this.nextId++;
    const answer = await new Promise<Answer>((resolve, reject) => {
      if (init.signal?.aborted) return reject(new DOMException('Aborted', 'AbortError'));
      this.pending.set(id, { resolve, reject });
      init.signal?.addEventListener('abort', () => {
        this.pending.delete(id);
        reject(new DOMException('Aborted', 'AbortError'));
      }, { once: true });
      this.send({ ...message, id } as RelayMessage);
    });
    if (answer.headers?.['x-omnichat-error'] === 'beeper-unreachable') throw beeperNotRunning();
    const empty = !answer.body?.length || [204, 205, 304].includes(answer.status);
    return new Response(empty ? null : new Uint8Array(answer.body!), { status: answer.status, headers: answer.headers });
  }

  private open(): void {
    this.setState('connecting');
    const Socket = this.options.WebSocketImpl ?? WebSocket;
    const ws = new Socket(roomUrl(this.options.origin ?? RELAY_ORIGIN, this.keys.roomId, 'phone'));
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    ws.onopen = () => ws.send(JSON.stringify({ type: 'auth', token: this.keys.authToken }));
    ws.onmessage = event => this.receive(event.data as string | ArrayBuffer);
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.dropSocket();
      if (this.state === 'closed' || this.state === 'unpaired') return;
      this.failPending(this.state === 'paused' ? this.unavailable() : offline('Lost the connection to your computer.'));
      if (this.state !== 'paused') this.setState('connecting');
      const delay = Math.min(30_000, (this.options.retryDelay ?? 1_000) * 2 ** this.attempts++);
      this.retryTimer = setTimeout(() => this.open(), delay * (0.8 + Math.random() * 0.4));
    };
  }

  private receive(data: string | ArrayBuffer): void {
    if (typeof data === 'string') {
      const control = parseControl(data);
      if (control?.type === 'ready') {
        this.attempts = 0;
        this.pingTimer = setInterval(() => this.ws?.readyState === 1 && this.ws.send('ping'), PING_EVERY);
        if (control.peers.some(peer => peer.role === 'host')) this.handshake();
        else this.setState('waiting');
      } else if (control?.type === 'joined' && control.peer.role === 'host') {
        this.handshake();
      } else if (control?.type === 'left') {
        this.session = new Session(this.keys, 'phone');
        this.handshaken = false;
        this.live = false;
        this.failPending(offline('Your computer went offline.'));
        this.setState('waiting');
      } else if (control?.type === 'error' && control.code === 'paused') {
        this.setState('paused');
      } else if (control?.type === 'error' && control.code === 'unauthorized') {
        if (this.options.waitForComputer && !this.paired) {
          this.setState('waiting');
          this.dropSocket();
          this.retryTimer = setTimeout(() => this.open(), this.options.codeRetryMs ?? 3_000);
          return;
        }
        this.setState('unpaired');
        this.dropSocket();
        this.failAll(this.unavailable());
      }
      return;
    }

    let opened;
    try {
      opened = this.session.open(readEnvelope(new Uint8Array(data)).frame);
    } catch {
      return; // Left over from an earlier session.
    }
    if (opened.type === 'ready') {
      this.handshaken = true;
    } else if (opened.type === 'data') {
      let message: RelayMessage;
      try {
        message = decodeMessage(opened.body);
      } catch {
        return;
      }
      if (message.t === 'status') {
        this.beeper = message.beeper;
        this.live = message.live ?? false;
        // The Bridge reports Beeper's status right after every handshake; only then are we ready.
        if (this.handshaken && this.state !== 'ready') {
          // The Bridge keeps the events coming until this phone leaves the room.
          this.send({ t: 'sub' });
          this.paired = true;
          this.setState('ready');
          for (const waiter of this.waiters) waiter.resolve();
          this.waiters.clear();
        } else {
          this.notify();
        }
      } else if (message.t === 'res') {
        this.pending.get(message.id)?.resolve(message);
        this.pending.delete(message.id);
      } else if (message.t === 'event') {
        const event = readEvent(message.body);
        if (event) for (const listener of this.eventListeners) listener(event);
      }
    }
  }

  private handshake(): void {
    this.handshaken = false;
    this.setState('connecting');
    this.ws?.send(writeEnvelope(0, this.session.start()));
  }

  private send(message: RelayMessage): void {
    for (const frame of this.session.seal(encodeMessage(message))) this.ws?.send(writeEnvelope(0, frame));
  }

  private dropSocket(): void {
    clearInterval(this.pingTimer);
    this.handshaken = false;
    this.live = false;
    this.session = new Session(this.keys, 'phone');
    const ws = this.ws;
    this.ws = undefined;
    if (ws && ws.readyState <= 1) ws.close(1000, 'Bye');
  }

  private unavailable(): BeeperApiError {
    if (this.state === 'unpaired') return offline('This phone is no longer paired with your computer. Scan the pairing code in OmniChat Bridge again.');
    if (this.state === 'waiting') return offline('Your computer is offline. Open OmniChat Bridge on the computer that runs Beeper Desktop.');
    if (this.state === 'paused') return offline('OmniChat’s relay is paused for maintenance. It reconnects on its own.');
    return offline('Can’t reach the OmniChat relay. Check your internet connection.');
  }

  private failPending(error: Error): void {
    for (const pending of this.pending.values()) pending.reject(error);
    this.pending.clear();
  }

  private failAll(error: Error): void {
    this.failPending(error);
    for (const waiter of this.waiters) waiter.reject(error);
    this.waiters.clear();
  }

  private setState(state: RelayState): void {
    if (this.state === state) return;
    this.state = state;
    this.notify();
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }
}

function offline(message: string): BeeperApiError {
  return new BeeperApiError('offline', message);
}

function beeperNotRunning(): BeeperApiError {
  return offline('Beeper Desktop isn’t running on your computer. Open it and turn on Settings → Integrations → Allow connections.');
}

function readEvent(body: Uint8Array): BeeperLiveEvent | undefined {
  try {
    const event = JSON.parse(new TextDecoder().decode(body));
    return typeof event?.type === 'string' && typeof event.chatID === 'string' ? event : undefined;
  } catch {
    return undefined;
  }
}

/** Any fetch body (JSON text, FormData uploads, bytes) becomes bytes plus the headers that describe them. */
async function encodeRequest(init: RequestInit): Promise<{ method: string; headers: Record<string, string>; body?: Uint8Array }> {
  const method = (init.method ?? 'GET').toUpperCase();
  const hasBody = init.body != null && method !== 'GET' && method !== 'HEAD';
  const request = new Request(RELAY_ORIGIN, { method, headers: init.headers, body: hasBody ? init.body : undefined });
  const headers = Object.fromEntries(request.headers);
  if (!hasBody) return { method, headers };
  const body = new Uint8Array(await request.arrayBuffer());
  return body.length ? { method, headers, body } : { method, headers };
}
