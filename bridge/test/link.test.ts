import { afterAll, describe, expect, it } from 'bun:test';
import { Beeper } from '../src/beeper';
import { RelayLink } from '../src/link';
import { createPairingSecret } from '../../src/relay/pairing';
import { roomKeys } from '../../src/relay/keys';
import { Session } from '../../src/relay/session';
import { decodeMessage, encodeMessage, type RelayMessage } from '../../src/relay/messages';
import { parseControl, readEnvelope, roomUrl, writeEnvelope } from '../../src/relay/wire';
import { fakeBeeper, fakeRelay } from './fakes';

const keys = roomKeys(createPairingSecret());
const relay = fakeRelay(keys.authToken);
const beeperServer = fakeBeeper('token');
const link = new RelayLink({ origin: relay.origin, keys, beeper: new Beeper(beeperServer.url, () => 'token'), retryDelay: 50 });
afterAll(() => {
  link.stop();
  relay.stop();
  beeperServer.stop();
});

/** The phone side, written against the shared protocol the app will use. */
async function connectPhone() {
  const ws = new WebSocket(roomUrl(relay.origin, keys.roomId, 'phone'));
  ws.binaryType = 'arraybuffer';
  const session = new Session(keys, 'phone');
  const inbox: RelayMessage[] = [];
  const waiting: ((message: RelayMessage) => void)[] = [];
  let resolveReady: () => void;
  const ready = new Promise<void>(resolve => (resolveReady = resolve));
  ws.addEventListener('message', event => {
    if (typeof event.data === 'string') {
      const control = parseControl(event.data);
      if (control?.type === 'ready' && control.peers.length) ws.send(writeEnvelope(0, session.start()));
      if (control?.type === 'joined') ws.send(writeEnvelope(0, session.start()));
      return;
    }
    const opened = session.open(readEnvelope(new Uint8Array(event.data)).frame);
    if (opened.type === 'ready') resolveReady();
    if (opened.type !== 'data') return;
    const message = decodeMessage(opened.body);
    const waiter = waiting.shift();
    if (waiter) waiter(message);
    else inbox.push(message);
  });
  await new Promise(resolve => ws.addEventListener('open', resolve));
  ws.send(JSON.stringify({ type: 'auth', token: keys.authToken }));
  await ready;
  return {
    ws,
    send: (message: RelayMessage) => session.seal(encodeMessage(message)).forEach(frame => ws.send(writeEnvelope(0, frame))),
    next: () => (inbox.length ? Promise.resolve(inbox.shift()!) : new Promise<RelayMessage>(resolve => waiting.push(resolve))),
  };
}

describe('relay link', () => {
  it('comes online, handshakes with the phone and reports Beeper status', async () => {
    link.start();
    const phone = await connectPhone();
    expect(await phone.next()).toEqual({ t: 'status', beeper: 'ok', live: false });
    expect(link.state).toBe('online');
    expect(link.phones).toBe(1);
    phone.ws.close();
  });

  it('answers Beeper requests over the encrypted session', async () => {
    const phone = await connectPhone();
    await phone.next();
    phone.send({ t: 'req', id: 9, method: 'GET', path: '/v1/accounts' });
    const response = await phone.next();
    expect(response).toMatchObject({ t: 'res', id: 9, status: 200 });
    phone.ws.close();
  });

  it('forwards live Beeper events while the phone is subscribed', async () => {
    const phone = await connectPhone();
    await phone.next();
    phone.send({ t: 'sub' });
    expect(await phone.next()).toEqual({ t: 'status', beeper: 'ok', live: true });
    const event = await phone.next();
    expect(event.t).toBe('event');
    expect(JSON.parse(new TextDecoder().decode((event as { body: Uint8Array }).body))).toMatchObject({ type: 'message.upserted', chatID: 'c1' });
    phone.ws.close();
  });

  it('tells the phone when the live events stop', async () => {
    const phone = await connectPhone();
    await phone.next();
    phone.send({ t: 'sub' });
    await phone.next();
    await phone.next();
    beeperServer.dropEvents();
    expect(await phone.next()).toEqual({ t: 'status', beeper: 'ok', live: false });
    phone.ws.close();
  });

  it('reconnects to the relay after the connection drops', async () => {
    const phone = await connectPhone();
    await phone.next();
    link.reconnect();
    const again = await connectPhone();
    expect(await again.next()).toEqual({ t: 'status', beeper: 'ok', live: false });
    phone.ws.close();
    again.ws.close();
  });
});
