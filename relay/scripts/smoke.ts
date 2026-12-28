// Pairs a throwaway host and phone through a deployed relay and runs one request end to end.
// Usage: bun scripts/smoke.ts [origin]
import { createPairingSecret } from '../../src/relay/pairing';
import { roomKeys } from '../../src/relay/keys';
import { Session } from '../../src/relay/session';
import { decodeMessage, encodeMessage } from '../../src/relay/messages';
import { parseControl, readEnvelope, roomUrl, writeEnvelope, type PeerRole, type RelayControl } from '../../src/relay/wire';
import { RELAY_ORIGIN } from '../../src/relay/origin';

const origin = process.argv[2] ?? RELAY_ORIGIN;
const keys = roomKeys(createPairingSecret());
const started = Date.now();
const elapsed = () => `${Date.now() - started} ms`;
setTimeout(() => fail('timed out'), 20_000);

function fail(reason: string): never {
  console.error(`smoke test failed: ${reason}`);
  process.exit(1);
}

function open(role: PeerRole) {
  const ws = new WebSocket(roomUrl(origin, keys.roomId, role));
  ws.binaryType = 'arraybuffer';
  const controls: ((control: RelayControl) => void)[] = [];
  const frames: ((peer: number, frame: Uint8Array) => void)[] = [];
  ws.addEventListener('message', event => {
    if (typeof event.data === 'string') {
      if (event.data === 'pong') return controls.shift()?.({ type: 'joined', peer: { id: -1, role } });
      const control = parseControl(event.data);
      if (control?.type === 'error') fail(`${role} got ${control.code}`);
      if (control) controls.shift()?.(control);
    } else {
      const { peer, frame } = readEnvelope(new Uint8Array(event.data));
      frames.shift()?.(peer, frame);
    }
  });
  const opened = new Promise<void>(resolve => ws.addEventListener('open', () => resolve()));
  return {
    ws,
    async auth() {
      await opened;
      ws.send(JSON.stringify({ type: 'auth', token: keys.authToken }));
      return this.control();
    },
    control: () => new Promise<RelayControl>(resolve => controls.push(resolve)),
    frame: () => new Promise<{ peer: number; frame: Uint8Array }>(resolve => frames.push((peer, frame) => resolve({ peer, frame }))),
  };
}

const host = open('host');
const hostReady = await host.auth();
if (hostReady.type !== 'ready') fail('host was not admitted');
console.log(`host joined room ${keys.roomId.slice(0, 8)}… after ${elapsed()}`);

const phone = open('phone');
const phoneReady = await phone.auth();
if (phoneReady.type !== 'ready' || phoneReady.peers[0]?.role !== 'host') fail('phone did not see the host');
console.log(`phone joined and sees the host after ${elapsed()}`);

const phoneSession = new Session(keys, 'phone');
const hostSession = new Session(keys, 'host');
phone.ws.send(writeEnvelope(0, phoneSession.start()));
const hello = await host.frame();
const opened = hostSession.open(hello.frame);
if (opened.type !== 'hello') fail('host could not open the hello');
host.ws.send(writeEnvelope(hello.peer, opened.reply));
if (phoneSession.open((await phone.frame()).frame).type !== 'ready') fail('phone could not finish the handshake');
console.log(`handshake done after ${elapsed()}`);

for (const frame of phoneSession.seal(encodeMessage({ t: 'req', id: 1, method: 'GET', path: '/v1/accounts' }))) phone.ws.send(writeEnvelope(0, frame));
const request = hostSession.open((await host.frame()).frame);
if (request.type !== 'data') fail('host could not open the request');
const message = decodeMessage(request.body);
if (message.t !== 'req' || message.path !== '/v1/accounts') fail('request arrived changed');

const answer = new TextEncoder().encode(JSON.stringify({ items: [] }));
for (const frame of hostSession.seal(encodeMessage({ t: 'res', id: 1, status: 200, body: answer }))) host.ws.send(writeEnvelope(hello.peer, frame));
const response = phoneSession.open((await phone.frame()).frame);
if (response.type !== 'data' || decodeMessage(response.body).t !== 'res') fail('phone could not open the response');
console.log(`request and response round trip after ${elapsed()}`);

const pong = phone.control();
phone.ws.send('ping');
await pong;
console.log(`keepalive answered after ${elapsed()}`);

host.ws.close(1000, 'done');
phone.ws.close(1000, 'done');
console.log('relay works');
process.exit(0);
