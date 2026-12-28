import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { toBase32 } from '../../src/relay/bytes';
import { createPairingSecret } from '../../src/relay/pairing';

export const DEFAULT_BEEPER_URL = 'http://localhost:23373';

export interface BridgeConfig {
  /** The pairing secret, base32. Whoever has it can read this computer's chats through OmniChat. */
  secret: string;
  beeperUrl: string;
  beeperToken?: string;
  /** OAuth client registered with Beeper Desktop for the sign-in page. */
  beeperClientId?: string;
  /** Opens the local page from a second launch without exposing it to other sites. */
  pageKey: string;
  startAtLogin?: boolean;
}

export function configDir(): string {
  const home = homedir();
  if (process.platform === 'darwin') return join(home, 'Library', 'Application Support', 'OmniChat Bridge');
  if (process.platform === 'win32') return join(process.env.APPDATA ?? join(home, 'AppData', 'Roaming'), 'OmniChat Bridge');
  return join(process.env.XDG_CONFIG_HOME ?? join(home, '.config'), 'omnichat-bridge');
}

export function loadConfig(dir = configDir()): BridgeConfig {
  const file = join(dir, 'config.json');
  const saved: Partial<BridgeConfig> = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  const config: BridgeConfig = {
    beeperUrl: DEFAULT_BEEPER_URL,
    ...saved,
    secret: saved.secret ?? toBase32(createPairingSecret()),
    pageKey: saved.pageKey ?? randomBytes(16).toString('hex'),
  };
  if (saved.secret !== config.secret || saved.pageKey !== config.pageKey) saveConfig(config, dir);
  return config;
}

export function saveConfig(config: BridgeConfig, dir = configDir()): void {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'config.json');
  writeFileSync(file, JSON.stringify(config, null, 2), { mode: 0o600 });
  // writeFileSync keeps an existing file's mode, so tighten it explicitly.
  chmodSync(file, 0o600);
}
