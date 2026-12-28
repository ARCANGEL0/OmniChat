import { DurableObject } from 'cloudflare:workers';
import { parseControl, readEnvelope, writeEnvelope, type Peer, type PeerRole, type RelayControl, type RelayErrorCode } from '../../src/relay/wire';

/** Sealed frames are at most a 256 KiB part plus headers; anything far bigger isn't ours. */
const MAX_FRAME = 1024 * 1024;
const MAX_PHONES = 4;
const MAX_UNAUTHENTICATED = 8;
/** Frames per socket per second. Far above what one person's chats need. */
const RATE_LIMIT = 200;
const DAY = 24 * 3600 * 1000;
const IDLE_LIFETIME = 90 * DAY;

/** Survives hibernation with the socket. */
interface Attachment {
  id: number;
  role: PeerRole;
  authed: boolean;
}

/**
 * One room per paired computer. The host is the user's OmniChat Bridge, phones are
 * OmniChat on their phone. The room never sees plaintext: it checks the room token
 * on the first message, then passes binary frames between host and phones, swapping
 * the peer id at the front so each side knows who a frame came from.
 *
 * Storage holds one row: the SHA-256 of the room token and when the room was last used.
 */
export class Room extends DurableObject<Env> {
  private rate = new Map<number, { second: number; count: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS room (auth_hash TEXT NOT NULL, last_seen INTEGER NOT NULL)');
    // Answered by the runtime without waking the room: the app's keepalive costs nothing.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(request: Request): Promise<Response> {
    const role = new URL(request.url).searchParams.get('role') as PeerRole;
    this.dropStaleUnauthenticated();
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, [role]);
    server.serializeAttachment({ id: this.newPeerId(), role, authed: false } satisfies Attachment);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const me = ws.deserializeAttachment() as Attachment;
    if (!me.authed) return this.authenticate(ws, me, typeof message === 'string' ? parseControl(message) : undefined);
    if (typeof message === 'string') return;
    if (message.byteLength > MAX_FRAME) return send(ws, { type: 'error', code: 'too-large' });
    if (this.overLimit(me.id)) return send(ws, { type: 'error', code: 'rate-limited' });

    const { peer, frame } = readEnvelope(new Uint8Array(message));
    const target = me.role === 'phone' ? this.sockets('host')[0] : this.sockets('phone').find(socket => attachment(socket).id === peer);
    target?.send(writeEnvelope(me.id, frame));
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    this.leave(ws);
    if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) ws.close(code, reason);
    else ws.close();
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.leave(ws);
  }

  /** Deletes a room nobody has opened for 90 days; the next pairing makes a new one. */
  async alarm(): Promise<void> {
    const row = this.ctx.storage.sql.exec<{ last_seen: number }>('SELECT last_seen FROM room').toArray()[0];
    if (!row) return;
    if (this.sockets().length > 0 || Date.now() - row.last_seen < IDLE_LIFETIME) {
      await this.ctx.storage.setAlarm(Math.max(row.last_seen, Date.now()) + IDLE_LIFETIME);
      return;
    }
    await this.ctx.storage.deleteAll();
  }

  private async authenticate(ws: WebSocket, me: Attachment, control: RelayControl | undefined): Promise<void> {
    if (control?.type !== 'auth') return reject(ws, 'bad-request');
    const hash = await sha256(control.token);
    const row = this.ctx.storage.sql.exec<{ auth_hash: string; last_seen: number }>('SELECT auth_hash, last_seen FROM room').toArray()[0];
    if (!row) {
      // Only the Bridge creates a room; it holds the pairing secret first.
      if (me.role !== 'host') return reject(ws, 'unauthorized');
      this.ctx.storage.sql.exec('INSERT INTO room (auth_hash, last_seen) VALUES (?, ?)', hash, Date.now());
      await this.ctx.storage.setAlarm(Date.now() + IDLE_LIFETIME);
    } else if (row.auth_hash !== hash) {
      return reject(ws, 'unauthorized');
    } else if (Date.now() - row.last_seen > DAY) {
      this.ctx.storage.sql.exec('UPDATE room SET last_seen = ?', Date.now());
    }

    // Latest wins: a restarted Bridge or a phone that reconnected replaces the old socket.
    if (me.role === 'host') this.sockets('host').filter(socket => socket !== ws && attachment(socket).authed).forEach(old => this.replace(old));
    const phones = this.sockets('phone').filter(socket => socket !== ws && attachment(socket).authed);
    if (me.role === 'phone' && phones.length >= MAX_PHONES) this.replace(phones[0]);

    ws.serializeAttachment({ ...me, authed: true } satisfies Attachment);
    const others = this.sockets(me.role === 'host' ? 'phone' : 'host').filter(socket => attachment(socket).authed);
    send(ws, { type: 'ready', you: me.id, peers: others.map(socket => peerOf(attachment(socket))) });
    for (const other of others) send(other, { type: 'joined', peer: peerOf(me) });
  }

  private replace(old: WebSocket): void {
    this.leave(old);
    old.serializeAttachment({ ...attachment(old), authed: false } satisfies Attachment);
    old.close(4001, 'Replaced by a newer connection');
  }

  private leave(ws: WebSocket): void {
    const me = attachment(ws);
    this.rate.delete(me.id);
    if (!me.authed) return;
    ws.serializeAttachment({ ...me, authed: false } satisfies Attachment);
    for (const other of this.sockets(me.role === 'host' ? 'phone' : 'host')) {
      if (attachment(other).authed) send(other, { type: 'left', peer: me.id });
    }
  }

  private dropStaleUnauthenticated(): void {
    const waiting = this.sockets().filter(socket => !attachment(socket).authed);
    for (const socket of waiting.slice(0, Math.max(0, waiting.length - MAX_UNAUTHENTICATED + 1))) socket.close(1008, 'Too many connections');
  }

  private overLimit(id: number): boolean {
    const second = Math.floor(Date.now() / 1000);
    const entry = this.rate.get(id);
    if (!entry || entry.second !== second) {
      this.rate.set(id, { second, count: 1 });
      return false;
    }
    return ++entry.count > RATE_LIMIT;
  }

  private newPeerId(): number {
    const taken = new Set(this.sockets().map(socket => attachment(socket)?.id));
    let id: number;
    do id = crypto.getRandomValues(new Uint32Array(1))[0] || 1;
    while (taken.has(id));
    return id;
  }

  private sockets(role?: PeerRole): WebSocket[] {
    return this.ctx.getWebSockets(role);
  }
}

function attachment(ws: WebSocket): Attachment {
  return ws.deserializeAttachment() as Attachment;
}

function peerOf(me: Attachment): Peer {
  return { id: me.id, role: me.role };
}

function send(ws: WebSocket, control: RelayControl): void {
  try {
    ws.send(JSON.stringify(control));
  } catch {
    // The socket is already closing; its close handler cleans up.
  }
}

function reject(ws: WebSocket, code: RelayErrorCode): void {
  send(ws, { type: 'error', code });
  ws.close(1008, code);
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}
