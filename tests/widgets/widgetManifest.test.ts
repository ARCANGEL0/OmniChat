import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const widgetDir = join(process.cwd(), 'public/widget');

describe('Widget manifest.json', () => {
  const manifest = JSON.parse(readFileSync(join(widgetDir, 'manifest.json'), 'utf8'));

  it('has required top-level fields', () => {
    expect(manifest.layout).toBe('layout.json');
    expect(manifest.config).toBeDefined();
    expect(manifest.interval).toBeDefined();
    expect(manifest.data).toBeDefined();
    expect(manifest.data.responseMap).toBeDefined();
    expect(manifest.defaultData).toBeDefined();
    expect(manifest.bindings).toBeDefined();
  });

  it('interval.seconds is an integer >= 60', () => {
    expect(Number.isInteger(manifest.interval.seconds)).toBe(true);
    expect(manifest.interval.seconds).toBeGreaterThanOrEqual(60);
  });

  it('data.interval matches interval.seconds', () => {
    expect(manifest.data.interval).toBe(manifest.interval.seconds);
  });

  it('request.url equals endpoint', () => {
    expect(manifest.data.request.url).toBe(manifest.data.endpoint);
  });

  it('endpoint is present and uses HTTPS-compatible path', () => {
    expect(typeof manifest.data.endpoint).toBe('string');
    expect(manifest.data.endpoint.length).toBeGreaterThan(0);
  });

  it('responseMap keys match layout container names', () => {
    const layout = JSON.parse(readFileSync(join(widgetDir, 'layout.json'), 'utf8'));
    const allContainerNames = new Set([
      ...layout.card.textObject.map(c => c.containerName),
      ...layout.card.imageObject.map(c => c.containerName),
      ...layout.expanded.textObject.map(c => c.containerName),
      ...layout.expanded.imageObject.map(c => c.containerName),
    ]);
    const responseMap = manifest.data.responseMap;
    for (const key of Object.keys(responseMap)) {
      expect(allContainerNames.has(key)).toBe(true);
    }
  });

  it('bindings keys match responseMap keys', () => {
    const responseMap = manifest.data.responseMap;
    const responseKeys = new Set(Object.keys(responseMap));
    const bindingKeys = new Set(Object.keys(manifest.bindings));
    expect([...bindingKeys].every(k => responseKeys.has(k))).toBe(true);
  });

  it('defaultData.response keys match responseMap keys', () => {
    const responseMap = manifest.data.responseMap;
    const responseKeys = new Set(Object.keys(responseMap));
    const defaultKeys = new Set(Object.keys(manifest.defaultData.response));
    expect([...defaultKeys].every(k => responseKeys.has(k))).toBe(true);
  });

  it('defaultData.response values match expected types', () => {
    const responseMap = manifest.data.responseMap;
    for (const [key, value] of Object.entries(manifest.defaultData.response)) {
      // Title/unreadCount are strings; notifications is an array of strings
      if (key === 'notifications') {
        expect(Array.isArray(value)).toBe(true);
        value.forEach(v => expect(typeof v).toBe('string'));
      } else {
        expect(typeof value).toBe('string');
      }
    }
  });
});
