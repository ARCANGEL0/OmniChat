import { afterEach, describe, expect, it } from 'bun:test';
import { Database } from 'bun:sqlite';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseControl, readEnvelope, writeEnvelope, type RelayControl } from '../../src/relay/wire';
import { startRelay, type Limits, type Relay } from '../src/server';
import { RoomStore } from '../src/store';

const TOKEN = 'a'.repeat(64);
const DOWNLOAD = 'https://example.org/bridge';
let rooms = 0;
const newRoom = () => (++rooms).toString(16).padStart(32, '0');
const sha256 = (text: string) => new Bun.CryptoHasher('sha256').update(text).digest('hex');

let running: { relay: Relay; dir: string }[] = [];
afterEach(() => {
  for (const { relay, dir } of running) {
    relay.stop();
    rmSync(dir, { recursive: true, force: true });
  }
  running = [];
});

function start(limits: Partial<Limits> = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'relay-test-'));
  const relay = startRelay({ dataDir: dir, downloadUrl: DOWNLOAD, port: 0, hostname: '127.0.0.1', statsPort: 0, limits });
  running.push({ relay, dir });
  return { relay, dir, http: relay.url, ws: relay.url.replace(/^http/, 'ws') };
}

interface Client {
  ws: WebSocket;
  next(): Promise<RelayControl | Uint8Array | string>;
  closed: Promise<number>;
}

function connect(base: string, room: string, role: 'host' | 'phone', token: string | null = TOKEN, ip = '203.0.113.7'): Promise<Client> {
  const ws = new WebSocket(`${base}/v1/rooms/${room}?role=${role}`, { headers: { 'CF-Connecting-IP': ip } });
  ws.binaryType = 'arraybuffer';
  const inbox: (RelayControl | Uint8Array | string)[] = [];
  const waiting: ((value: RelayControl | Uint8Array | string) => void)[] = [];
  ws.addEventListener('message', event => {
    const data = event.data as string | ArrayBuffer;
    const value = typeof data !== 'string' ? new Uint8Array(data) : data === 'pong' ? data : parseControl(data)!;
    const waiter = waiting.shift();
    if (waiter) waiter(value);
    else inbox.push(value);
  });
  const closed = new Promise<number>(resolve => ws.addEventListener('close', event => resolve(event.code)));
  return new Promise(resolve => ws.addEventListener('open', () => {
    if (token !== null) ws.send(JSON.stringify({ type: 'auth', token }));
    resolve({ ws, closed, next: () => (inbox.length ? Promise.resolve(inbox.shift()!) : new Promise(done => waiting.push(done))) });
  }));
}

async function ready(client: Client) {
  const message = await client.next();
  expect(message).toMatchObject({ type: 'ready' });
  return message as Extract<RelayControl, { type: 'ready' }>;
}

describe('relay over HTTP', () => {
  it('answers health checks and sends /get to the Bridge download', async () => {
    const { http } = start();
    expect(await (await fetch(`${http}/health`)).text()).toBe('ok');
    const download = await fetch(`${http}/get`, { redirect: 'manual' });
    expect(download.status).toBe(302);
    expect(download.headers.get('Location')).toBe(DOWNLOAD);
  });

  it('refuses malformed room requests', async () => {
    const { http } = start();
    expect((await fetch(`${http}/v1/rooms/not-a-room?role=host`)).status).toBe(404);
    expect((await fetch(`${http}/v1/rooms/${newRoom()}?role=admin`)).status).toBe(400);
    expect((await fetch(`${http}/v1/rooms/${newRoom()}?role=host`)).status).toBe(426);
  });
});

describe('room', () => {
  it('lets the host register a room and keeps only hashes on disk', async () => {
    const { ws, dir } = start();
    const room = newRoom();
    const host = await connect(ws, room, 'host');
    expect((await ready(host)).peers).toEqual([]);
    const rows = new Database(join(dir, 'relay.db')).query<{ room: string; auth_hash: string }, []>('SELECT room, auth_hash FROM rooms').all();
    expect(rows).toEqual([{ room: sha256(room), auth_hash: sha256(TOKEN) }]);
  });

  it('does not let a phone create a room', async () => {
    const { ws } = start();
    const phone = await connect(ws, newRoom(), 'phone');
    expect(await phone.next()).toEqual({ type: 'error', code: 'unauthorized' });
    expect(await phone.closed).toBe(1008);
  });

  it('turns away a phone with the wrong token', async () => {
    const { ws } = start();
    const room = newRoom();
    await ready(await connect(ws, room, 'host'));
    const phone = await connect(ws, room, 'phone', 'b'.repeat(64));
    expect(await phone.next()).toEqual({ type: 'error', code: 'unauthorized' });
  });

  it('introduces the phone and the host to each other', async () => {
    const { ws } = start();
    const room = newRoom();
    const host = await connect(ws, room, 'host');
    const hostReady = await ready(host);
    const phone = await connect(ws, room, 'phone');
    const phoneReady = await ready(phone);
    expect(phoneReady.peers).toEqual([{ id: hostReady.you, role: 'host' }]);
    expect(await host.next()).toEqual({ type: 'joined', peer: { id: phoneReady.you, role: 'phone' } });
  });

  it('passes sealed frames between the two, naming the other end', async () => {
    const { ws } = start();
    const room = newRoom();
    const host = await connect(ws, room, 'host');
    const hostReady = await ready(host);
    const phone = await connect(ws, room, 'phone');
    const phoneReady = await ready(phone);
    await host.next();

    phone.ws.send(writeEnvelope(0, new Uint8Array([1, 2, 3])));
    expect(readEnvelope((await host.next()) as Uint8Array)).toEqual({ peer: phoneReady.you, frame: new Uint8Array([1, 2, 3]) });
    host.ws.send(writeEnvelope(phoneReady.you, new Uint8Array([4, 5])));
    expect(readEnvelope((await phone.next()) as Uint8Array)).toEqual({ peer: hostReady.you, frame: new Uint8Array([4, 5]) });
  });

  it('tells the host when the phone leaves', async () => {
    const { ws } = start();
    const room = newRoom();
    const host = await connect(ws, room, 'host');
    await ready(host);
    const phone = await connect(ws, room, 'phone');
    const { you } = await ready(phone);
    await host.next();
    phone.ws.close();
    expect(await host.next()).toEqual({ type: 'left', peer: you });
  });

  it('replaces the host when the Bridge reconnects', async () => {
    const { ws } = start();
    const room = newRoom();
    const first = await connect(ws, room, 'host');
    await ready(first);
    const second = await connect(ws, room, 'host');
    await ready(second);
    expect(await first.closed).toBe(4001);
  });

  it('refuses frames over the size limit', async () => {
    const { ws } = start({ maxFrame: 1024 });
    const room = newRoom();
    const host = await connect(ws, room, 'host');
    await ready(host);
    host.ws.send(new Uint8Array(2048));
    expect(await host.next()).toEqual({ type: 'error', code: 'too-large' });
  });

  it('answers the app keepalive', async () => {
    const { ws } = start();
    const host = await connect(ws, newRoom(), 'host');
    await ready(host);
    host.ws.send('ping');
    expect(await host.next()).toBe('pong');
  });

  it('closes a socket that never sends its token', async () => {
    const { ws } = start({ authTimeoutMs: 50 });
    const silent = await connect(ws, newRoom(), 'host', null);
    expect(await silent.closed).toBe(1008);
  });
});

describe('limits', () => {
  it('slows a room that sends too fast instead of dropping its frames', async () => {
    const { ws } = start({ roomFramesPerSecond: 20, roomBurstFrames: 2 });
    const room = newRoom();
    const host = await connect(ws, room, 'host');
    await ready(host);
    const phone = await connect(ws, room, 'phone');
    await ready(phone);
    await host.next();

    const started = Date.now();
    for (let i = 0; i < 6; i++) phone.ws.send(writeEnvelope(0, new Uint8Array([i])));
    const frames = [];
    for (let i = 0; i < 6; i++) frames.push(readEnvelope((await host.next()) as Uint8Array).frame[0]);
    expect(frames).toEqual([0, 1, 2, 3, 4, 5]);
    expect(Date.now() - started).toBeGreaterThanOrEqual(150);
  });

  it('cuts off a connection that floods its room', async () => {
    const { ws } = start({ roomBytesPerSecond: 1000, roomBurstBytes: 1000, roomQueueBytes: 4000 });
    const room = newRoom();
    const host = await connect(ws, room, 'host');
    await ready(host);
    const phone = await connect(ws, room, 'phone');
    await ready(phone);
    for (let i = 0; i < 10; i++) phone.ws.send(writeEnvelope(0, new Uint8Array(900)));
    expect(await phone.closed).toBe(1008);
  });

  it('closes a room for the day once it passes its daily traffic cap', async () => {
    const { ws } = start({ roomBytesPerDay: 2000 });
    const room = newRoom();
    const host = await connect(ws, room, 'host');
    await ready(host);
    const phone = await connect(ws, room, 'phone');
    await ready(phone);
    await host.next();
    for (let i = 0; i < 3; i++) phone.ws.send(writeEnvelope(0, new Uint8Array(900)));
    expect(await phone.closed).toBe(1008);
    const again = await connect(ws, room, 'phone');
    expect(await again.next()).toEqual({ type: 'error', code: 'rate-limited' });
  });

  it('refuses an address that opens connections too quickly', async () => {
    const { http } = start({ connectionsPerIpPerMinute: 2 });
    const attempt = () => fetch(`${http}/v1/rooms/${newRoom()}?role=host`, { headers: { Upgrade: 'websocket', 'CF-Connecting-IP': '198.51.100.9' } });
    await attempt();
    await attempt();
    expect((await attempt()).status).toBe(429);
    const other = await fetch(`${http}/v1/rooms/${newRoom()}?role=host`, { headers: { Upgrade: 'websocket', 'CF-Connecting-IP': '198.51.100.10' } });
    expect(other.status).not.toBe(429);
  });

  it('limits how many new rooms one address can make', async () => {
    const { ws } = start({ newRoomsPerIpPerHour: 1 });
    await ready(await connect(ws, newRoom(), 'host'));
    const second = await connect(ws, newRoom(), 'host');
    expect(await second.next()).toEqual({ type: 'error', code: 'rate-limited' });
  });
});

describe('operator controls', () => {
  it('pauses when a paused file appears, telling everyone why', async () => {
    const { ws, http, dir } = start();
    const host = await connect(ws, newRoom(), 'host');
    await ready(host);
    writeFileSync(join(dir, 'paused'), '');
    expect(await host.next()).toEqual({ type: 'error', code: 'paused' });
    expect(await host.closed).toBe(4003);
    expect((await fetch(`${http}/health`)).status).toBe(503);
    const late = await connect(ws, newRoom(), 'host');
    expect(await late.next()).toEqual({ type: 'error', code: 'paused' });
  });

  it('reports counts on the stats port without room ids', async () => {
    const { ws, relay } = start();
    const room = newRoom();
    await ready(await connect(ws, room, 'host'));
    const stats = (await (await fetch(relay.statsUrl!)).json()) as { connections: unknown; rooms: unknown };
    expect(stats.connections).toEqual({ bridges: 1, phones: 0, waiting: 0 });
    expect(stats.rooms).toEqual({ active: 1, stored: 1 });
    expect(JSON.stringify(stats)).not.toContain(room);
  });
});

describe('room store', () => {
  it('forgets rooms nobody used for the idle period', () => {
    const dir = mkdtempSync(join(tmpdir(), 'relay-store-'));
    let clock = Date.UTC(2026, 0, 1);
    const store = new RoomStore(join(dir, 'relay.db'), () => clock);
    store.create('old', 'hash');
    clock += 91 * 24 * 3600 * 1000;
    store.create('new', 'hash');
    expect(store.removeIdle(90 * 24 * 3600 * 1000)).toBe(1);
    expect(store.find('old')).toBeUndefined();
    expect(store.find('new')).toBeDefined();
    store.close();
    rmSync(dir, { recursive: true, force: true });
  });
});
