import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRelay } from '../relay/worker.js';

const env = { RELAY_TOKEN: 'secret-token', ALLOWED_TARGETS: '["https://beeper.example"]' };
const request = (path: string, init: RequestInit = {}) => new Request(`https://relay.example${path}`, init);
const authorized = { Authorization: 'Bearer secret-token' };

afterEach(() => vi.unstubAllGlobals());

describe('Cloudflare relay', () => {
  it('answers preflight without contacting an upstream', async () => {
    const relay = createRelay(env);
    const response = await relay(request('/proxy/https%3A%2F%2Fbeeper.example/v1/info', { method: 'OPTIONS' }));
    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });

  it('forwards only allowlisted targets with Authorization and CORS', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"ok":true}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const relay = createRelay(env);
    const response = await relay(request('/proxy/https%3A%2F%2Fbeeper.example/v1/info?detail=1', { headers: authorized }));
    expect(response.status).toBe(200);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://beeper.example/v1/info?detail=1');
    expect(init.headers.get('Authorization')).toBe('Bearer secret-token');
  });

  it('ships a parseable ALLOWED_TARGETS example', () => {
    const toml = readFileSync(resolve(process.cwd(), 'relay/wrangler.toml.example'), 'utf8');
    const match = toml.match(/^ALLOWED_TARGETS\s*=\s*(".+")$/m);
    expect(match).not.toBeNull();
    expect(JSON.parse(JSON.parse(match![1]))).toEqual(['https://beeper.example']);
  });

  it('rejects arbitrary upstreams and missing relay auth without leaking details', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const relay = createRelay(env);
    expect((await relay(request('/proxy/https%3A%2F%2Fevil.example/v1/info', { headers: authorized }))).status).toBe(403);
    expect((await relay(request('/proxy/https%3A%2F%2Fbeeper.example/v1/info'))).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
