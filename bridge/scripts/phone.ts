// Plays the phone against a running Bridge: pairs with its code, then calls the Beeper API.
// Usage: bun scripts/phone.ts "<pairing code>" [/v1/path ...]
import { decodeMessage, encodeMessage, type RelayMessage } from '../../src/relay/messages';
import { roomKeys } from '../../src/relay/keys';
import { RELAY_ORIGIN } from '../../src/relay/origin';
import { readPairingCode } from '../../src/relay/pairing';
import { Session } from '../../src/relay/session';
import { parseControl, readEnvelope, roomUrl, writeEnvelope } from '../../src/relay/wire';

const [code, ...paths] = process.argv.slice(2);
if (!code) throw new Error('Pass the pairing code shown by the Bridge');
const keys = roomKeys(readPairingCode(code));
const session = new Session(keys, 'phone');
const ws = new WebSocket(roomUrl(process.env.RELAY_ORIGIN ?? RELAY_ORIGIN, keys.roomId, 'phone'));
ws.binaryType = 'arraybuffer';
setTimeout(() => {
  console.error('No answer from the Bridge within 20 s');
  process.exit(1);
}, 20_000);

const answers = new Map<number, (message: RelayMessage) => void>();
let resolveReady: () => void;
const ready = new Promise<void>(resolve => (resolveReady = resolve));

ws.addEventListener('message', event => {
  if (typeof event.data === 'string') {
    const control = parseControl(event.data);
    if (control?.type === 'error') throw new Error(`Relay refused the phone: ${control.code}`);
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
});
ws.addEventListener('open', () => ws.send(JSON.stringify({ type: 'auth', token: keys.authToken })));

await ready;
let id = 0;
for (const path of paths.length ? paths : ['/v1/accounts']) {
  const started = Date.now();
  const answer = new Promise<RelayMessage>(resolve => answers.set(++id, resolve));
  for (const frame of session.seal(encodeMessage({ t: 'req', id, method: 'GET', path }))) ws.send(writeEnvelope(0, frame));
  const response = (await answer) as Extract<RelayMessage, { t: 'res' }>;
  const body = new TextDecoder().decode(response.body ?? new Uint8Array());
  console.log(`GET ${path} → ${response.status} in ${Date.now() - started} ms: ${body.slice(0, 160)}${body.length > 160 ? '…' : ''}`);
}
ws.close();
process.exit(0);
