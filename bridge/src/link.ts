import type { RoomKeys } from '../../src/relay/keys';
import { decodeMessage, encodeMessage, type BeeperStatus, type RelayMessage } from '../../src/relay/messages';
import { Session } from '../../src/relay/session';
import { parseControl, readEnvelope, roomUrl, writeEnvelope } from '../../src/relay/wire';
import type { Beeper } from './beeper';
import { handleRequest } from './handler';

export type LinkState = 'connecting' | 'online' | 'offline' | 'unauthorized' | 'paused';

interface Options {
  origin: string;
  keys: RoomKeys;
  beeper: Beeper;
  /** First reconnect delay; it doubles up to a minute. */
  retryDelay?: number;
}

interface Phone {
  session: Session;
  stopEvents?: () => void;
  /** Beeper confirmed the event subscription for this phone. */
  live?: boolean;
}

/** The Bridge's end of its relay room, as host. Every phone that joins gets its own encrypted session. */
export class RelayLink {
  state: LinkState = 'offline';
  onChange?: () => void;
  private ws?: WebSocket;
  private running = false;
  private attempts = 0;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private pingTimer?: ReturnType<typeof setInterval>;
  private statusTimer?: ReturnType<typeof setInterval>;
  private lastStatus?: BeeperStatus;
  private connected = new Map<number, Phone>();

  constructor(private readonly options: Options) {}

  /** Phones that finished the handshake. */
  get phones(): number {
    return [...this.connected.values()].filter(phone => phone.session.ready).length;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.connect();
    this.statusTimer = setInterval(() => void this.watchBeeper(), 30_000);
  }

  stop(): void {
    this.running = false;
    clearTimeout(this.retryTimer);
    clearInterval(this.statusTimer);
    this.disconnect();
    this.setState('offline');
  }

  /** Drops the connection and dials again, for example after the network changed. */
  reconnect(): void {
    this.ws?.close(4000, 'Reconnecting');
  }

  private connect(): void {
    this.setState('connecting');
    const ws = new WebSocket(roomUrl(this.options.origin, this.options.keys.roomId, 'host'));
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    ws.addEventListener('open', () => ws.send(JSON.stringify({ type: 'auth', token: this.options.keys.authToken })));
    ws.addEventListener('message', event => this.receive(event.data as string | ArrayBuffer));
    ws.addEventListener('close', () => {
      if (this.ws !== ws) return;
      this.disconnect();
      if (!this.running || this.state === 'unauthorized') return;
      if (this.state !== 'paused') this.setState('offline');
      const delay = Math.min(60_000, (this.options.retryDelay ?? 1_000) * 2 ** this.attempts++);
      this.retryTimer = setTimeout(() => this.connect(), delay * (0.8 + Math.random() * 0.4));
    });
  }

  private disconnect(): void {
    clearInterval(this.pingTimer);
    for (const phone of this.connected.values()) phone.stopEvents?.();
    this.connected.clear();
    const ws = this.ws;
    this.ws = undefined;
    if (ws && ws.readyState <= WebSocket.OPEN) ws.close(1000, 'Bye');
  }

  private receive(data: string | ArrayBuffer): void {
    if (typeof data === 'string') {
      const control = parseControl(data);
      if (control?.type === 'ready') {
        this.attempts = 0;
        // Protocol pings are answered by Cloudflare for free; they keep NATs from dropping the socket.
        this.pingTimer = setInterval(() => this.ws?.ping(), 30_000);
        this.setState('online');
      } else if (control?.type === 'left') {
        this.connected.get(control.peer)?.stopEvents?.();
        this.connected.delete(control.peer);
        this.onChange?.();
      } else if (control?.type === 'error' && control.code === 'paused') {
        this.setState('paused');
      } else if (control?.type === 'error' && control.code === 'unauthorized') {
        this.setState('unauthorized');
      }
      return;
    }

    const { peer, frame } = readEnvelope(new Uint8Array(data));
    let phone = this.connected.get(peer);
    if (!phone) {
      phone = { session: new Session(this.options.keys, 'host') };
      this.connected.set(peer, phone);
    }
    let opened;
    try {
      opened = phone.session.open(frame);
    } catch {
      return; // A frame from an older session, or noise. Dropping it is all we can do.
    }
    if (opened.type === 'hello') {
      phone.stopEvents?.();
      phone.stopEvents = undefined;
      phone.live = false;
      this.ws?.send(writeEnvelope(peer, opened.reply));
      this.onChange?.();
      void this.sendStatus(peer);
    } else if (opened.type === 'data') {
      let message: RelayMessage;
      try {
        message = decodeMessage(opened.body);
      } catch {
        return;
      }
      void this.handle(peer, phone, message);
    }
  }

  private async handle(peer: number, phone: Phone, message: RelayMessage): Promise<void> {
    if (message.t === 'sub') {
      phone.stopEvents ??= this.options.beeper.events(
        event => this.send(peer, { t: 'event', body: new TextEncoder().encode(event) }),
        live => this.setLive(peer, phone, live),
      );
    } else if (message.t === 'unsub') {
      phone.stopEvents?.();
      phone.stopEvents = undefined;
      phone.live = false;
    } else if (message.t === 'req' || message.t === 'fetch') {
      this.send(peer, await handleRequest(message, { beeper: this.options.beeper }));
    }
  }

  private send(peer: number, message: RelayMessage): void {
    const phone = this.connected.get(peer);
    if (!phone?.session.ready || this.ws?.readyState !== WebSocket.OPEN) return;
    for (const frame of phone.session.seal(encodeMessage(message))) this.ws.send(writeEnvelope(peer, frame));
  }

  private async sendStatus(peer: number): Promise<void> {
    this.lastStatus = await this.options.beeper.status();
    this.send(peer, { t: 'status', beeper: this.lastStatus, live: this.connected.get(peer)?.live ?? false });
  }

  private setLive(peer: number, phone: Phone, live: boolean): void {
    if (phone.live === live) return;
    phone.live = live;
    this.send(peer, { t: 'status', beeper: this.lastStatus ?? 'ok', live });
  }

  /** Tells connected phones when Beeper Desktop starts, stops or signs out. */
  private async watchBeeper(): Promise<void> {
    if (!this.phones) return;
    const status = await this.options.beeper.status();
    if (status === this.lastStatus) return;
    this.lastStatus = status;
    for (const [peer, phone] of this.connected) this.send(peer, { t: 'status', beeper: status, live: phone.live ?? false });
    this.onChange?.();
  }

  private setState(state: LinkState): void {
    if (this.state === state) return;
    this.state = state;
    this.onChange?.();
  }
}
