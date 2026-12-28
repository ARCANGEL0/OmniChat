import { env, exports } from 'cloudflare:workers';
import { runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { parseControl, readEnvelope, writeEnvelope, type RelayControl } from '../../src/relay/wire';

const TOKEN = 'a'.repeat(64);
let rooms = 0;
const newRoom = () => (++rooms).toString(16).padStart(32, '0');

interface Client {
  ws: WebSocket;
  next(): Promise<RelayControl | Uint8Array>;
  closed: Promise<number>;
}

async function connect(room: string, role: 'host' | 'phone', token = TOKEN): Promise<Client> {
  const response = await exports.default.fetch(`http://relay.test/v1/rooms/${room}?role=${role}`, { headers: { Upgrade: 'websocket' } });
  const ws = response.webSocket!;
  ws.accept();
  const inbox: (RelayControl | Uint8Array)[] = [];
  const waiting: ((value: RelayControl | Uint8Array) => void)[] = [];
  // Binary messages arrive as Blobs here; decoding them in a chain keeps the order they were sent in.
  let order = Promise.resolve();
  ws.addEventListener('message', event => {
    order = order.then(async () => {
      const data = event.data as string | Blob | ArrayBuffer;
      const value = typeof data === 'string' ? parseControl(data)! : new Uint8Array(data instanceof Blob ? await data.arrayBuffer() : data);
      const waiter = waiting.shift();
      if (waiter) waiter(value);
      else inbox.push(value);
    });
  });
  const closed = new Promise<number>(resolve => ws.addEventListener('close', event => resolve(event.code)));
  ws.send(JSON.stringify({ type: 'auth', token }));
  return { ws, closed, next: () => (inbox.length ? Promise.resolve(inbox.shift()!) : new Promise(resolve => waiting.push(resolve))) };
}

async function ready(client: Client) {
  const message = await client.next();
  expect(message).toMatchObject({ type: 'ready' });
  return message as Extract<RelayControl, { type: 'ready' }>;
}

describe('relay worker', () => {
  it('answers health checks and sends /get to the Bridge download', async () => {
    expect(await (await exports.default.fetch('http://relay.test/health')).text()).toBe('ok');
    const download = await exports.default.fetch('http://relay.test/get', { redirect: 'manual' });
    expect(download.status).toBe(302);
    expect(download.headers.get('Location')).toBe(env.BRIDGE_DOWNLOAD_URL);
  });

  it('refuses malformed room requests', async () => {
    expect((await exports.default.fetch('http://relay.test/v1/rooms/not-a-room?role=host')).status).toBe(404);
    expect((await exports.default.fetch(`http://relay.test/v1/rooms/${newRoom()}?role=admin`)).status).toBe(400);
    expect((await exports.default.fetch(`http://relay.test/v1/rooms/${newRoom()}?role=host`)).status).toBe(426);
  });
});

describe('room', () => {
  it('lets the host register a room and keeps only the token hash', async () => {
    const room = newRoom();
    const host = await connect(room, 'host');
    expect((await ready(host)).peers).toEqual([]);
    await runInDurableObject(env.ROOMS.getByName(room), (_, state) => {
      const row = state.storage.sql.exec<{ auth_hash: string }>('SELECT auth_hash FROM room').one();
      expect(row.auth_hash).toMatch(/^[0-9a-f]{64}$/);
      expect(row.auth_hash).not.toBe(TOKEN);
    });
  });

  it('does not let a phone create a room', async () => {
    const phone = await connect(newRoom(), 'phone');
    expect(await phone.next()).toEqual({ type: 'error', code: 'unauthorized' });
    expect(await phone.closed).toBe(1008);
  });

  it('turns away a phone with the wrong token', async () => {
    const room = newRoom();
    await ready(await connect(room, 'host'));
    const phone = await connect(room, 'phone', 'b'.repeat(64));
    expect(await phone.next()).toEqual({ type: 'error', code: 'unauthorized' });
    expect(await phone.closed).toBe(1008);
  });

  it('introduces the phone and the host to each other', async () => {
    const room = newRoom();
    const host = await connect(room, 'host');
    const { you: hostId } = await ready(host);
    const phone = await connect(room, 'phone');
    const phoneReady = await ready(phone);
    expect(phoneReady.peers).toEqual([{ id: hostId, role: 'host' }]);
    expect(await host.next()).toEqual({ type: 'joined', peer: { id: phoneReady.you, role: 'phone' } });
  });

  it('passes sealed frames between the two, naming the other end', async () => {
    const room = newRoom();
    const host = await connect(room, 'host');
    const { you: hostId } = await ready(host);
    const phone = await connect(room, 'phone');
    const { you: phoneId } = await ready(phone);
    await host.next();

    phone.ws.send(writeEnvelope(0, Uint8Array.of(1, 2, 3)));
    expect(readEnvelope((await host.next()) as Uint8Array)).toEqual({ peer: phoneId, frame: Uint8Array.of(1, 2, 3) });
    host.ws.send(writeEnvelope(phoneId, Uint8Array.of(4, 5)));
    expect(readEnvelope((await phone.next()) as Uint8Array)).toEqual({ peer: hostId, frame: Uint8Array.of(4, 5) });
  });

  it('tells the host when the phone leaves', async () => {
    const room = newRoom();
    const host = await connect(room, 'host');
    await ready(host);
    const phone = await connect(room, 'phone');
    const { you: phoneId } = await ready(phone);
    await host.next();
    phone.ws.close(1000, 'bye');
    expect(await host.next()).toEqual({ type: 'left', peer: phoneId });
  });

  it('replaces the host when the Bridge reconnects', async () => {
    const room = newRoom();
    const oldHost = await connect(room, 'host');
    const { you: oldId } = await ready(oldHost);
    const phone = await connect(room, 'phone');
    await ready(phone);
    const newHost = await connect(room, 'host');
    const { you: newId } = await ready(newHost);
    expect(await oldHost.closed).toBe(4001);
    expect(await phone.next()).toEqual({ type: 'left', peer: oldId });
    expect(await phone.next()).toEqual({ type: 'joined', peer: { id: newId, role: 'host' } });
  });

  it('refuses frames over the size limit', async () => {
    const room = newRoom();
    const host = await connect(room, 'host');
    await ready(host);
    host.ws.send(new Uint8Array(1024 * 1024 + 8));
    expect(await host.next()).toEqual({ type: 'error', code: 'too-large' });
  });

  it('removes a room nobody has used for 90 days', async () => {
    const room = newRoom();
    const host = await connect(room, 'host');
    await ready(host);
    host.ws.close(1000, 'done');
    await host.closed;
    const stub = env.ROOMS.getByName(room);
    await runInDurableObject(stub, (_, state) => {
      state.storage.sql.exec('UPDATE room SET last_seen = ?', Date.now() - 91 * 24 * 3600 * 1000);
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    await runInDurableObject(stub, (_, state) => {
      expect(state.storage.sql.exec("SELECT name FROM sqlite_master WHERE name = 'room'").toArray()).toEqual([]);
    });
  });
});
