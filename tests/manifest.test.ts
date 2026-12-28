// @vitest-environment node
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import manifest from '../app.json';
import pkg from '../package.json';
import { PROVIDER_ORIGINS } from '../src/services/netFetch';
import { RELAY_ORIGIN } from '../src/relay/origin';

const sourceFiles = (dir: string): string[] => readdirSync(dir).flatMap(name => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? sourceFiles(path) : /\.(ts|tsx)$/.test(name) ? [path] : [];
});
const source = sourceFiles('src').filter(path => !path.includes('/dev/') && !path.endsWith('DevModeUI.tsx')).map(path => readFileSync(path, 'utf8')).join('\n');
const network = manifest.permissions.find(permission => permission.name === 'network')!;

describe('app.json', () => {
  it('passes the Even Hub listing rules', () => {
    expect(manifest.package_id).toMatch(/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)+$/);
    expect(manifest.edition).toBe('202601');
    expect(manifest.name.length).toBeLessThanOrEqual(20);
    expect(manifest.name.toLowerCase()).not.toContain('even');
    expect(manifest.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(manifest.version).toBe(pkg.version);
    expect(manifest.min_sdk_version).toBe(pkg.dependencies['@evenrealities/even_hub_sdk']);
    expect(manifest).not.toHaveProperty('min_app_version');
    expect(manifest.supported_languages).toEqual(['en']);
  });

  it('whitelists bare origins only, with no wildcard or path', () => {
    for (const origin of network.whitelist!) expect(origin).toMatch(/^(https|wss):\/\/[a-z0-9.-]+$/);
  });

  it('whitelists exactly the relay and the preset providers the code calls', () => {
    expect(network.whitelist).toEqual([RELAY_ORIGIN, RELAY_ORIGIN.replace(/^https/, 'wss'), ...[...PROVIDER_ORIGINS].sort()]);
  });

  it('declares every permission it uses and uses every permission it declares', () => {
    const used = new Set(['network']);
    if (source.includes('audioControl(')) used.add('g2-microphone');
    if (source.includes('captureImageFromCamera(')) used.add('camera');
    if (source.includes('pickImageFromAlbum(')) used.add('album');
    if (source.includes('getAppLocation(')) used.add('location');
    expect(new Set(manifest.permissions.map(permission => permission.name))).toEqual(used);
    for (const permission of manifest.permissions) {
      expect(permission.desc.length).toBeGreaterThan(0);
      expect(permission.desc.length).toBeLessThanOrEqual(300);
    }
  });
});
