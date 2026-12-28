import { describe, expect, it } from 'bun:test';
import { mkdtempSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig, saveConfig } from '../src/config';

describe('config', () => {
  it('creates a pairing secret on first run and keeps it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bridge-'));
    const first = loadConfig(dir);
    expect(first.secret).toMatch(/^[A-Z2-7]{52}$/);
    expect(first.beeperUrl).toBe('http://localhost:23373');
    expect(loadConfig(dir).secret).toBe(first.secret);
  });

  it('saves settings readable only by the user', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bridge-'));
    saveConfig({ ...loadConfig(dir), beeperToken: 'token' }, dir);
    expect(loadConfig(dir).beeperToken).toBe('token');
    if (process.platform !== 'win32') expect(statSync(join(dir, 'config.json')).mode & 0o777).toBe(0o600);
  });
});
