import type { Server, ServerWebSocket } from 'bun';
import { timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { parseControl, readEnvelope, writeEnvelope, type Peer, type PeerRole, type RelayControl, type RelayErrorCode } from '../../src/relay/wire';
import { Alerts } from './alerts';
import { Bucket, BucketsByKey } from './limits';
import { RoomStore } from './store';

export interface Limits {
  /** Largest binary frame. Sealed frames are a 256 KiB part plus headers. */
  maxFrame: number;
  phonesPerRoom: number;
  /** Sockets per room that haven't sent their token yet. */
  waitingPerRoom: number;
  authTimeoutMs: number;
  /** Above this rate a room's frames wait in a queue instead of being dropped. */
  roomBytesPerSecond: number;
  roomBurstBytes: number;
  roomFramesPerSecond: number;
  roomBurstFrames: number;
  /** A queue this full means a flood, and the sender is cut off. */
  roomQueueBytes: number;
  roomBytesPerDay: number;
  connectionsPerIpPerMinute: number;
  openConnectionsPerIp: number;
  newRoomsPerIpPerHour: number;
  idleRoomDays: number;
}

const MiB = 1024 * 1024;

// An open conversation is about 320 frames an hour and a 32 MB video is 128 frames, so these only
// ever stop floods. Per-IP numbers are high because a mobile carrier puts many people behind one IP.
export const DEFAULT_LIMITS: Limits = {
  maxFrame: MiB,
  phonesPerRoom: 4,
  waitingPerRoom: 8,
  authTimeoutMs: 10_000,
  roomBytesPerSecond: 8 * MiB,
  roomBurstBytes: 256 * MiB,
  roomFramesPerSecond: 400,
  roomBurstFrames: 4000,
  roomQueueBytes: 64 * MiB,
  roomBytesPerDay: 20 * 1024 * MiB,
  connectionsPerIpPerMinute: 120,
  openConnectionsPerIp: 200,
  newRoomsPerIpPerHour: 30,
  idleRoomDays: 90,
};

export interface RelayOptions {
  dataDir: string;
  downloadUrl: string;
  port?: number;
  hostname?: string;
  statsPort?: number;
  statsHostname?: string;
  alertWebhook?: string;
  /** Sends an alert once a day's traffic passes this many bytes. */
  alertDailyBytes?: number;
  paused?: boolean;
  limits?: Partial<Limits>;
  now?: () => number;
}

export interface Relay {
  url: string;
  statsUrl?: string;
  stop(): void;
}

interface Connection {
  roomKey: string;
  role: PeerRole;
  ip: string;
  id: number;
  authed: boolean;
  authTimer?: ReturnType<typeof setTimeout>;
}

type Socket = ServerWebSocket<Connection>;

interface Queued {
  from: Socket;
  to: Socket;
  data: Uint8Array;
}

class Room {
  host?: Socket;
  phones = new Map<number, Socket>();
  waiting = new Set<Socket>();
  queue: Queued[] = [];
  queuedBytes = 0;
  draining?: ReturnType<typeof setTimeout>;

  constructor(readonly bytes: Bucket, readonly frames: Bucket) {}

  peers(role: PeerRole): Socket[] {
    if (role === 'host') return this.host ? [this.host] : [];
    return [...this.phones.values()];
  }

  everyone(): Socket[] {
    return [...this.waiting, ...this.peers('host'), ...this.peers('phone')];
  }

  get empty(): boolean {
    return !this.host && this.phones.size === 0 && this.waiting.size === 0;
  }
}

const ROOM_PATH = /^\/v1\/rooms\/([0-9a-f]{32})$/;
const HOUR = 3600 * 1000;

/**
 * Passes sealed frames between a paired computer (the host) and its phones. It never sees what's
 * inside: it checks the room token on the first message, then forwards binary frames with the
 * sender's peer id swapped in.
 */
export function startRelay(options: RelayOptions): Relay {
  const limits = { ...DEFAULT_LIMITS, ...options.limits };
  const now = options.now ?? Date.now;
  const store = new RoomStore(join(options.dataDir, 'relay.db'), now);
  const alerts = new Alerts(options.alertWebhook, now);
  const rooms = new Map<string, Room>();
  const daily = new Map<string, { day: string; bytes: number }>();
  const openByIp = new Map<string, number>();
  const connectionsByIp = new BucketsByKey(limits.connectionsPerIpPerMinute / 60, limits.connectionsPerIpPerMinute, now);
  const newRoomsByIp = new BucketsByKey(limits.newRoomsPerIpPerHour / 3600, limits.newRoomsPerIpPerHour, now);
  const hits: Record<string, number> = {};
  const started = now();
  let unflushedBytes = 0;
  let lastSweep = 0;
  let paused = isPaused();

  function isPaused(): boolean {
    return options.paused === true || existsSync(join(options.dataDir, 'paused'));
  }

  function today(): string {
    return new Date(now()).toISOString().slice(0, 10);
  }

  function hit(kind: string, text: string): void {
    hits[kind] = (hits[kind] ?? 0) + 1;
    alerts.send(kind, text);
  }

  function roomFor(key: string): Room {
    let room = rooms.get(key);
    if (!room) {
      room = new Room(new Bucket(limits.roomBytesPerSecond, limits.roomBurstBytes, now), new Bucket(limits.roomFramesPerSecond, limits.roomBurstFrames, now));
      rooms.set(key, room);
    }
    return room;
  }

  function usedToday(key: string): { day: string; bytes: number } {
    const day = today();
    let used = daily.get(key);
    if (!used || used.day !== day) {
      used = { day, bytes: 0 };
      daily.set(key, used);
    }
    return used;
  }

  function authenticate(ws: Socket, control: RelayControl | undefined): void {
    if (control?.type !== 'auth') return reject(ws, 'bad-request');
    const { roomKey, role, ip } = ws.data;
    if (usedToday(roomKey).bytes >= limits.roomBytesPerDay) return reject(ws, 'rate-limited');

    const authHash = sha256(control.token);
    const stored = store.find(roomKey);
    if (!stored) {
      // Only the Bridge creates a room; it holds the pairing secret first.
      if (role !== 'host') return reject(ws, 'unauthorized');
      if (!newRoomsByIp.take(ip)) {
        hit('ip-rooms', 'One address made too many new rooms in an hour; refusing more for now.');
        return reject(ws, 'rate-limited');
      }
      store.create(roomKey, authHash);
    } else if (!sameHash(stored.authHash, authHash)) {
      return reject(ws, 'unauthorized');
    } else {
      store.touch(roomKey, stored.lastSeen);
    }

    clearTimeout(ws.data.authTimer);
    const room = roomFor(roomKey);
    room.waiting.delete(ws);
    // Latest wins: a restarted Bridge or a phone that reconnected replaces the old socket.
    if (role === 'host' && room.host) replace(room.host);
    if (role === 'phone' && room.phones.size >= limits.phonesPerRoom) replace(room.phones.values().next().value!);

    ws.data.id = newPeerId(room);
    ws.data.authed = true;
    if (role === 'host') room.host = ws;
    else room.phones.set(ws.data.id, ws);

    const others = room.peers(role === 'host' ? 'phone' : 'host');
    send(ws, { type: 'ready', you: ws.data.id, peers: others.map(peerOf) });
    for (const other of others) send(other, { type: 'joined', peer: peerOf(ws) });
  }

  function replace(old: Socket): void {
    leave(old);
    old.close(4001, 'Replaced by a newer connection');
  }

  function leave(ws: Socket): void {
    const room = rooms.get(ws.data.roomKey);
    if (!room) return;
    room.waiting.delete(ws);
    if (ws.data.authed) {
      ws.data.authed = false;
      if (room.host === ws) room.host = undefined;
      if (room.phones.get(ws.data.id) === ws) room.phones.delete(ws.data.id);
      for (const other of room.peers(ws.data.role === 'host' ? 'phone' : 'host')) send(other, { type: 'left', peer: ws.data.id });
    }
    dropQueued(room, entry => entry.to === ws);
    if (room.empty) {
      clearTimeout(room.draining);
      rooms.delete(ws.data.roomKey);
    }
  }

  function forward(room: Room, from: Socket, to: Socket, data: Uint8Array): void {
    const used = usedToday(from.data.roomKey);
    used.bytes += data.length;
    if (used.bytes > limits.roomBytesPerDay) {
      hit('daily-cap', 'A room passed its daily traffic cap and is closed until tomorrow (UTC).');
      for (const ws of room.everyone()) reject(ws, 'rate-limited');
      return;
    }

    if (room.queue.length === 0 && room.bytes.waitFor(data.length) === 0 && room.frames.waitFor() === 0) {
      room.bytes.take(data.length);
      room.frames.take();
      deliver(to, data);
      return;
    }

    room.queue.push({ from, to, data });
    room.queuedBytes += data.length;
    if (room.queuedBytes > limits.roomQueueBytes) {
      hit('flood', 'A connection kept sending far faster than its room allows; it was cut off.');
      dropQueued(room, entry => entry.from === from);
      reject(from, 'rate-limited');
      return;
    }
    if (room.queue.length === 1) hit('slowed', 'A room went over its traffic rate; its frames are being queued.');
    if (!room.draining) drain(room);
  }

  function drain(room: Room): void {
    room.draining = undefined;
    while (room.queue.length > 0) {
      const next = room.queue[0];
      const wait = Math.max(room.bytes.waitFor(next.data.length), room.frames.waitFor());
      if (wait > 0) {
        room.draining = setTimeout(() => drain(room), wait);
        return;
      }
      room.bytes.take(next.data.length);
      room.frames.take();
      room.queue.shift();
      room.queuedBytes -= next.data.length;
      deliver(next.to, next.data);
    }
  }

  function dropQueued(room: Room, matches: (entry: Queued) => boolean): void {
    room.queue = room.queue.filter(entry => !matches(entry));
    room.queuedBytes = room.queue.reduce((total, entry) => total + entry.data.length, 0);
  }

  function deliver(to: Socket, data: Uint8Array): void {
    if (to.readyState !== 1) return;
    to.send(data);
    unflushedBytes += data.length;
  }

  function maintain(): void {
    store.addTraffic(today(), unflushedBytes);
    unflushedBytes = 0;
    connectionsByIp.sweep();
    newRoomsByIp.sweep();
    for (const [key, used] of daily) if (used.day !== today()) daily.delete(key);
    if (now() - lastSweep > HOUR) {
      lastSweep = now();
      const removed = store.removeIdle(limits.idleRoomDays * 24 * HOUR);
      if (removed) console.log(`[relay] removed ${removed} rooms unused for ${limits.idleRoomDays} days`);
    }
    if (options.alertDailyBytes && store.trafficSince(today()) > options.alertDailyBytes) {
      hit('daily-traffic', `Today's traffic passed ${(options.alertDailyBytes / 1e9).toFixed(0)} GB.`);
    }
  }

  function checkPause(): void {
    const next = isPaused();
    if (next === paused) return;
    paused = next;
    alerts.send(paused ? 'paused' : 'resumed', paused ? 'Paused: everyone was disconnected and new connections are refused.' : 'Resumed.');
    if (paused) for (const room of rooms.values()) for (const ws of room.everyone()) reject(ws, 'paused', 4003);
  }

  function snapshot() {
    const roomList = [...rooms.values()];
    return {
      paused,
      uptimeSeconds: Math.round((now() - started) / 1000),
      connections: {
        bridges: roomList.filter(room => room.host).length,
        phones: roomList.reduce((total, room) => total + room.phones.size, 0),
        waiting: roomList.reduce((total, room) => total + room.waiting.size, 0),
      },
      rooms: { active: rooms.size, stored: store.count() },
      traffic: {
        todayMB: Math.round((store.trafficSince(today()) + unflushedBytes) / 1e6),
        monthMB: Math.round((store.trafficSince(`${today().slice(0, 7)}-01`) + unflushedBytes) / 1e6),
      },
      limitsHit: hits,
      memoryMB: Math.round(process.memoryUsage().rss / 1e6),
    };
  }

  const server: Server<Connection> = Bun.serve<Connection>({
    port: options.port ?? 8080,
    hostname: options.hostname ?? '0.0.0.0',
    fetch(request, server) {
      const url = new URL(request.url);
      if (url.pathname === '/health') return paused ? new Response('paused', { status: 503 }) : new Response('ok');
      if (url.pathname === '/get') return Response.redirect(options.downloadUrl, 302);

      const match = ROOM_PATH.exec(url.pathname);
      if (!match) return new Response('Not found', { status: 404 });
      const role = url.searchParams.get('role');
      if (role !== 'host' && role !== 'phone') return new Response('Unknown role', { status: 400 });
      if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });

      // Behind a proxy every request comes from the proxy itself; the real address arrives in this header.
      const ip = request.headers.get('cf-connecting-ip') ?? server.requestIP(request)?.address ?? 'unknown';
      if (!connectionsByIp.take(ip) || (openByIp.get(ip) ?? 0) >= limits.openConnectionsPerIp) {
        hit('ip-connections', 'One address opened too many connections; refusing it for a minute.');
        return new Response('Too many connections', { status: 429 });
      }
      const data: Connection = { roomKey: sha256(match[1]), role, ip, id: 0, authed: false };
      return server.upgrade(request, { data }) ? undefined : new Response('Upgrade failed', { status: 400 });
    },
    websocket: {
      maxPayloadLength: limits.maxFrame * 2,
      backpressureLimit: limits.roomQueueBytes,
      closeOnBackpressureLimit: true,
      idleTimeout: 120,
      open(ws) {
        openByIp.set(ws.data.ip, (openByIp.get(ws.data.ip) ?? 0) + 1);
        if (paused) return reject(ws, 'paused', 4003);
        const room = roomFor(ws.data.roomKey);
        room.waiting.add(ws);
        if (room.waiting.size > limits.waitingPerRoom) room.waiting.values().next().value!.close(1008, 'Too many connections');
        ws.data.authTimer = setTimeout(() => ws.data.authed || ws.close(1008, 'No token'), limits.authTimeoutMs);
      },
      message(ws, message) {
        // The app's keepalive; browsers can't send WebSocket pings.
        if (message === 'ping') return void ws.send('pong');
        if (!ws.data.authed) return authenticate(ws, typeof message === 'string' ? parseControl(message) : undefined);
        if (typeof message === 'string') return;
        if (message.byteLength > limits.maxFrame) return send(ws, { type: 'error', code: 'too-large' });

        const room = rooms.get(ws.data.roomKey);
        if (!room) return;
        let envelope;
        try {
          envelope = readEnvelope(message);
        } catch {
          return;
        }
        const target = ws.data.role === 'phone' ? room.host : room.phones.get(envelope.peer);
        if (target) forward(room, ws, target, writeEnvelope(ws.data.id, envelope.frame));
      },
      close(ws) {
        clearTimeout(ws.data.authTimer);
        const open = (openByIp.get(ws.data.ip) ?? 1) - 1;
        if (open > 0) openByIp.set(ws.data.ip, open);
        else openByIp.delete(ws.data.ip);
        leave(ws);
      },
    },
  });

  const stats = options.statsPort === undefined ? undefined : Bun.serve({
    port: options.statsPort,
    hostname: options.statsHostname ?? '127.0.0.1',
    fetch: () => Response.json(snapshot()),
  });

  const timers = [setInterval(maintain, 60_000), setInterval(checkPause, 2_000)];
  maintain();

  return {
    url: `http://${server.hostname}:${server.port}`,
    statsUrl: stats && `http://${stats.hostname}:${stats.port}`,
    stop() {
      timers.forEach(clearInterval);
      for (const room of rooms.values()) clearTimeout(room.draining);
      maintain();
      server.stop(true);
      stats?.stop(true);
      store.close();
    },
  };
}

function newPeerId(room: Room): number {
  const taken = new Set(room.everyone().map(ws => ws.data.id));
  let id: number;
  do id = crypto.getRandomValues(new Uint32Array(1))[0];
  while (id === 0 || taken.has(id));
  return id;
}

function peerOf(ws: Socket): Peer {
  return { id: ws.data.id, role: ws.data.role };
}

function send(ws: Socket, control: RelayControl): void {
  if (ws.readyState === 1) ws.send(JSON.stringify(control));
}

function reject(ws: Socket, code: RelayErrorCode, closeCode = 1008): void {
  send(ws, { type: 'error', code });
  ws.close(closeCode, code);
}

function sha256(text: string): string {
  return new Bun.CryptoHasher('sha256').update(text).digest('hex');
}

function sameHash(a: string, b: string): boolean {
  return a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
}
