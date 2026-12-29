import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const manifest = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8'));
const setup = readFileSync(new URL('../src/phone/screens/SetupScreen.tsx', import.meta.url), 'utf8');
const client = readFileSync(new URL('../src/services/beeperClient.ts', import.meta.url), 'utf8');
const main = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8');

test('repository is generic and does not hardcode a personal Beeper server', () => {
  assert.equal(manifest.name, 'OmniChat');
  assert.equal(manifest.package_id, 'com.arcxlo.omnichat');
  assert.match(setup, /initialConfig\?\.baseUrl \?\? ''/);
  assert.match(setup, /initialConfig\?\.token \?\? ''/);
  assert.doesNotMatch(setup, /useState\(['"]https?:\/\//);
  assert.doesNotMatch(client, /DEFAULT_BASE_URL/);
});

test('development log forwarding is gated and no automatic discovery is imported', () => {
  assert.match(main, /if \(import\.meta\.env\.DEV\)/);
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(app, /findBeeperDesktop/);
  assert.doesNotMatch(app, /clearFailedBeeperConnection/);
});

test('manifest requests only documented permissions and current SDK', () => {
  assert.equal(manifest.min_sdk_version, '0.0.16');
  assert.deepEqual(manifest.permissions.map(permission => permission.name).sort(), ['camera', 'g2-microphone', 'network']);
  assert.equal(manifest.permissions.find(permission => permission.name === 'g2-microphone').desc.includes('voice'), true);
});

test('setup guidance points to Beeper Desktop Settings → Integrations', () => {
  const disclaimer = readFileSync(new URL('../src/components/Disclaimer.tsx', import.meta.url), 'utf8');
  for (const content of [setup, disclaimer]) assert.match(content.replace(/\s+/g, ' '), /Settings → Integrations/);
  assert.match(setup, /Allow connections/);
  assert.match(setup, /Allow sensitive actions/);
});
