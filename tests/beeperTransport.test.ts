import { describe, expect, it, vi } from 'vitest';
import { beeperFetch, type BeeperTransport } from '../src/services/beeperTransport';
import { BeeperClient } from '../src/services/beeperClient';

const transportReturning = (body: unknown) => {
  const request = vi.fn<BeeperTransport['request']>(async () => new Response(JSON.stringify(body), { status: 200 }));
  return { request };
};

describe('beeperFetch', () => {
  it('sends server paths through the transport without a token', async () => {
    const transport = transportReturning({ ok: true });
    await beeperFetch({ baseUrl: 'https://relay.test/beeper', token: 'relay', transport }, 'https://relay.test/beeper/v1/assets/serve?url=mxc%3A%2F%2Fa');
    expect(transport.request).toHaveBeenCalledWith('/v1/assets/serve?url=mxc%3A%2F%2Fa', {});
  });

  it('adds the token for the direct server only', async () => {
    const fetchImpl = vi.fn(async () => new Response('x')) as unknown as typeof fetch;
    await beeperFetch({ baseUrl: 'https://beeper.test', token: 'secret' }, 'https://beeper.test/v1/info', {}, fetchImpl);
    await beeperFetch({ baseUrl: 'https://beeper.test', token: 'secret' }, 'https://cdn.test/a.png', {}, fetchImpl);
    const calls = (fetchImpl as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls;
    expect(new Headers(calls[0][1].headers).get('Authorization')).toBe('Bearer secret');
    expect(new Headers(calls[1][1].headers).get('Authorization')).toBeNull();
  });
});

describe('BeeperClient with a transport', () => {
  it('passes API paths to the transport', async () => {
    const transport = transportReturning({ items: [] });
    const client = new BeeperClient({ baseUrl: 'https://relay.test/beeper', token: 'relay', transport });
    await client.listAccounts();
    expect(transport.request.mock.calls[0][0]).toBe('/v1/accounts');
  });
});
