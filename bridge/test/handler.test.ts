import { afterAll, describe, expect, it } from 'bun:test';
import { Beeper } from '../src/beeper';
import { handleRequest } from '../src/handler';
import { fakeBeeper } from './fakes';

const beeperServer = fakeBeeper('token');
afterAll(() => beeperServer.stop());
const beeper = new Beeper(beeperServer.url, () => 'token');
const text = (body?: Uint8Array) => new TextDecoder().decode(body);

describe('handleRequest', () => {
  it('calls Beeper Desktop with the token the Bridge holds', async () => {
    const response = await handleRequest({ t: 'req', id: 1, method: 'GET', path: '/v1/accounts?limit=5' }, { beeper });
    expect(response).toMatchObject({ t: 'res', id: 1, status: 200 });
    expect(JSON.parse(text(response.body))[0].network).toBe('WhatsApp');
    expect(beeperServer.requests.at(-1)).toMatchObject({ path: '/v1/accounts?limit=5', auth: 'Bearer token' });
  });

  it('ignores any Authorization header the phone sends', async () => {
    await handleRequest({ t: 'req', id: 2, method: 'GET', path: '/v1/info', headers: { Authorization: 'Bearer someone-else' } }, { beeper });
    expect(beeperServer.requests.at(-1)?.auth).toBe('Bearer token');
  });

  it('only allows Beeper API paths', async () => {
    for (const path of ['/oauth/token', '/v0/mcp', '/v1/../oauth/token', 'http://evil.test/v1/info', '/v1/ws']) {
      const response = await handleRequest({ t: 'req', id: 3, method: 'GET', path }, { beeper });
      expect(response.status).toBe(403);
    }
  });

  it('passes the request body through', async () => {
    const body = new TextEncoder().encode('{"text":"hello"}');
    await handleRequest({ t: 'req', id: 4, method: 'POST', path: '/v1/chats/c1/messages', headers: { 'Content-Type': 'application/json' }, body }, { beeper });
    expect(beeperServer.requests.at(-1)).toMatchObject({ method: 'POST', body: '{"text":"hello"}' });
  });

  it('reports when Beeper Desktop is not running', async () => {
    const offline = new Beeper('http://127.0.0.1:9', () => 'token');
    const response = await handleRequest({ t: 'req', id: 5, method: 'GET', path: '/v1/info' }, { beeper: offline });
    expect(response.status).toBe(503);
    expect(response.headers?.['x-omnichat-error']).toBe('beeper-unreachable');
  });

  it('fetches a custom endpoint for the phone', async () => {
    const seen: Request[] = [];
    const fetcher = async (input: URL, init: RequestInit) => {
      seen.push(new Request(input.toString(), init));
      return new Response('{"text":"transcribed"}', { status: 200, headers: { 'Content-Type': 'application/json', 'Set-Cookie': 'x=1' } });
    };
    const response = await handleRequest({ t: 'fetch', id: 6, method: 'POST', url: 'http://localhost:11434/v1/chat/completions', headers: { Authorization: 'Bearer user-key' } }, { beeper, fetch: fetcher });
    expect(response).toMatchObject({ t: 'res', id: 6, status: 200, headers: { 'content-type': 'application/json' } });
    expect(response.headers?.['set-cookie']).toBeUndefined();
    expect(seen[0].headers.get('Authorization')).toBe('Bearer user-key');
  });

  it('reaches a local server configured without a scheme over plain HTTP', async () => {
    const seen: string[] = [];
    const fetcher = async (input: URL) => {
      seen.push(input.toString());
      return new Response('{"data":[]}', { status: 200 });
    };
    await handleRequest({ t: 'fetch', id: 8, method: 'GET', url: 'localhost:11434/v1/models' }, { beeper, fetch: fetcher });
    expect(seen).toEqual(['http://localhost:11434/v1/models']);
  });

  it('refuses custom endpoints that are not http or https', async () => {
    const response = await handleRequest({ t: 'fetch', id: 7, method: 'GET', url: 'file:///etc/passwd' }, { beeper });
    expect(response.status).toBe(403);
  });
});
