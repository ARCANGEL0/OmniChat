// Plays the phone against a running OmniChat Bridge: pairs with its code, calls the Beeper API,
// and with --subscribe waits for one live event. Used by the Bridge's end-to-end tests and for debugging.
// Usage: bun scripts/phone.ts "<pairing code>" [/v1/path ...] [--subscribe] [--timeout <seconds>]
// RELAY_ORIGIN points it at another relay, such as a local one.
import { decodeMessage, encodeMessage, type RelayMessage } from '../src/relay/messages';
import { roomKeys } from '../src/relay/keys';
import { RELAY_ORIGIN } from '../src/relay/origin';
import { readPairingCode } from '../src/relay/pairing';
import { Session } from '../src/relay/session';
import { parseControl, readEnvelope, roomUrl, writeEnvelope } from '../src/relay/wire';

const args = process.argv.slice(2);
const subscribe = args.includes('--subscribe');
const timeoutAt = args.indexOf('--timeout');
const timeoutSeconds = timeoutAt >= 0 ? Number(args[timeoutAt + 1]) : 20;
const [code, ...paths] = args.filter((arg, i) => !arg.startsWith('--') && (timeoutAt < 0 || i !== timeoutAt + 1));
if (!code) throw new Error('Pass the pairing code shown by the Bridge or OmniChat');

const keys = roomKeys(readPairingCode(code));
const session = new Session(keys, 'phone');
const ws = new WebSocket(roomUrl(process.env.RELAY_ORIGIN ?? RELAY_ORIGIN, keys.roomId, 'phone'));
ws.binaryType = 'arraybuffer';

setTimeout(() => {
  console.error(`No answer from the Bridge within ${timeoutSeconds} s`);
  process.exit(1);
}, timeoutSeconds * 1000);

const answers = new Map<number, (message: RelayMessage) => void>();
let onEvent: ((body: Uint8Array) => void) | undefined;
let resolveReady: () => void;
const ready = new Promise<void>(resolve => (resolveReady = resolve));

ws.addEventListener('message', event => {
  if (typeof event.data === 'string') {
    const control = parseControl(event.data);
    if (control?.type === 'error') {
      console.error(`Relay refused the phone: ${control.code}`);
      process.exit(1);
    }
    const hostOnline = (control?.type === 'ready' && control.peers.some(peer => peer.role === 'host')) || (control?.type === 'joined' && control.peer.role === 'host');
    if (hostOnline) ws.send(writeEnvelope(0, session.start()));
    if (control?.type === 'ready' && !hostOnline) console.log('Waiting for the Bridge to come online…');
    return;
  }
  const opened = session.open(readEnvelope(new Uint8Array(event.data as ArrayBuffer)).frame);
  if (opened.type === 'ready') resolveReady();
  if (opened.type !== 'data') return;
  const message = decodeMessage(opened.body);
  if (message.t === 'status') console.log(`Bridge says Beeper Desktop is: ${message.beeper}`);
  if (message.t === 'res') answers.get(message.id)?.(message);
  if (message.t === 'event') onEvent?.(message.body);
});
ws.addEventListener('open', () => ws.send(JSON.stringify({ type: 'auth', token: keys.authToken })));
await ready;

const send = (message: RelayMessage) => session.seal(encodeMessage(message)).forEach(frame => ws.send(writeEnvelope(0, frame)));
let id = 0;
for (const path of paths.length || subscribe ? paths : ['/v1/accounts']) {
  const started = Date.now();
  const answer = new Promise<RelayMessage>(resolve => answers.set(++id, resolve));
  send({ t: 'req', id, method: 'GET', path });
  const response = (await answer) as Extract<RelayMessage, { t: 'res' }>;
  const body = response.body ?? new Uint8Array();
  const text = new TextDecoder().decode(body.subarray(0, 160));
  console.log(`GET ${path} → ${response.status} in ${Date.now() - started} ms, ${body.length} bytes: ${text}${body.length > 160 ? '…' : ''}`);
}
if (subscribe) {
  const event = new Promise<Uint8Array>(resolve => (onEvent = resolve));
  send({ t: 'sub' });
  const body = await event;
  console.log(`event: ${JSON.parse(new TextDecoder().decode(body)).type}`);
}
ws.close();
process.exit(0);
