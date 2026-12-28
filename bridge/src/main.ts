import { fromBase32, toBase32 } from '../../src/relay/bytes';
import { roomKeys } from '../../src/relay/keys';
import { RELAY_ORIGIN } from '../../src/relay/origin';
import { createPairingSecret, pairingCode, typedCode } from '../../src/relay/pairing';
import { Beeper } from './beeper';
import { loadConfig, saveConfig } from './config';
import { RelayLink } from './link';
import { PAGE_PORT, startPage } from './page';
import { startSignIn } from './signin';
import { openBrowser, setStartAtLogin, startsAtLogin } from './system';

const background = process.argv.includes('--background');
const config = loadConfig();
const beeper = new Beeper(config.beeperUrl, () => config.beeperToken);
const secret = () => fromBase32(config.secret)!;

function connect(): RelayLink {
  const link = new RelayLink({ origin: RELAY_ORIGIN, keys: roomKeys(secret()), beeper });
  link.start();
  return link;
}

let link = connect();

const page = startPage(config.pageKey, {
  async state() {
    return { beeper: await beeper.status(), relay: link.state, phones: link.phones, typedCode: typedCode(secret()), startAtLogin: startsAtLogin() };
  },
  qrText: () => pairingCode(secret()),
  startSignIn: redirectUri => startSignIn(config.beeperUrl, redirectUri, config.beeperClientId),
  saveToken(token, clientId) {
    config.beeperToken = token;
    if (clientId) config.beeperClientId = clientId;
    saveConfig(config);
    link.reconnect(); // phones get the new Beeper status on their next handshake
  },
  setStartAtLogin(enabled) {
    setStartAtLogin(enabled);
    config.startAtLogin = enabled;
    saveConfig(config);
  },
  newPairingCode() {
    // A new secret means a new room: phones paired with the old code can't reach this computer anymore.
    link.stop();
    config.secret = toBase32(createPairingSecret());
    saveConfig(config);
    link = connect();
  },
});

if (!page) {
  // Another Bridge is already running; show its page instead of starting a second one.
  if (!background) openBrowser(`http://127.0.0.1:${PAGE_PORT}/?key=${config.pageKey}`);
  console.log('OmniChat Bridge is already running.');
  process.exit(0);
}

console.log(`OmniChat Bridge is running. Keep this window open while you use OmniChat.\nSettings and pairing: ${page.url}`);
if (!background) openBrowser(page.url);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    link.stop();
    page.stop();
    process.exit(0);
  });
}
