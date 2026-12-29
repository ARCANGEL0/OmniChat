import { mkdirSync } from 'node:fs';
import { DEFAULT_LIMITS, startRelay, type Limits } from './server';

const env = process.env;

// Each limit can be set with a variable named after it: roomBytesPerDay is RELAY_ROOM_BYTES_PER_DAY.
const limits: Partial<Limits> = {};
for (const name of Object.keys(DEFAULT_LIMITS) as (keyof Limits)[]) {
  const value = env[`RELAY_${name.replace(/[A-Z]/g, letter => `_${letter}`).toUpperCase()}`];
  if (value) limits[name] = Number(value);
}

const dataDir = env.RELAY_DATA ?? './data';
mkdirSync(dataDir, { recursive: true });

const relay = startRelay({
  dataDir,
  downloadUrl: env.RELAY_DOWNLOAD_URL ?? 'https://github.com/ARCANGEL0/OmniChat/releases/latest',
  port: Number(env.RELAY_PORT ?? 8080),
  hostname: env.RELAY_HOST ?? '0.0.0.0',
  statsPort: Number(env.RELAY_STATS_PORT ?? 8081),
  statsHostname: env.RELAY_STATS_HOST ?? '127.0.0.1',
  alertWebhook: env.RELAY_ALERT_WEBHOOK || undefined,
  alertDailyBytes: env.RELAY_ALERT_DAILY_GB ? Number(env.RELAY_ALERT_DAILY_GB) * 1e9 : undefined,
  paused: env.RELAY_PAUSED === '1',
  limits,
});

console.log(`[relay] listening on ${relay.url}, stats on ${relay.statsUrl}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    relay.stop();
    process.exit(0);
  });
}
