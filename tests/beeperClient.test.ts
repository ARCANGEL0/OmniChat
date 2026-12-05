import { afterEach, describe, expect, it, vi } from 'vitest';
import { BeeperClient } from '../src/services/beeperClient';
import { BeeperApiError } from '../src/services/beeperErrors';

afterEach(() => vi.unstubAllGlobals());

const config = { baseUrl: 'https://beeper.example.test/v1/', token: 'secret-token' };

describe('BeeperClient archive boundary', () => {
  it.each([
    [true, 'archive'],
    [false, 'unarchive'],
  ])('sends the explicit archived=%s mutation to %s a chat', async archived => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const client = new BeeperClient(config);

    await client.setChatArchived('chat/with spaces', archived);

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://beeper.example.test/v1/chats/chat%2Fwith%20spaces/archive');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer secret-token');
    expect(JSON.parse(init.body)).toEqual({ archived });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
});

describe('BeeperClient account discovery', () => {
  it('accepts a top-level account array from current Beeper Desktop', async () => {
    const accounts = [
      { accountID: 'discordgo.1', network: 'Discord', status: 'connected', user: { id: 'one' } },
      { accountID: 'local-whatsapp_1', network: 'WhatsApp', status: 'connected', user: { id: 'two' } },
      { accountID: 'telegram.1', network: 'Telegram', status: 'connected', user: { id: 'three' } },
    ];
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(accounts), { status: 200 })));
    const client = new BeeperClient(config);
    await expect(client.listAccounts()).resolves.toEqual(accounts);
  });

  it('accepts object-wrapped account lists for compatibility', async () => {
    const accounts = [{ accountID: 'discordgo.1', network: 'Discord', status: 'connected', user: { id: 'one' } }];
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ items: accounts }), { status: 200 })));
    const client = new BeeperClient(config);
    await expect(client.listAccounts()).resolves.toEqual(accounts);
  });
});

describe('BeeperClient repository isolation', () => {
  it('rejects chats outside the requested account', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ items: [{ id: 'same-id', accountID: 'account-b' }] }), { status: 200 })));
    const client = new BeeperClient(config);
    await expect(client.listChats({ accountIDs: ['account-a'] })).rejects.toThrow(/outside the requested account/i);
  });

  it('rejects ambiguous or cross-account message responses', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ items: [{ id: 'same-message', chatID: 'same-chat', accountID: 'account-b' }] }), { status: 200 })));
    const client = new BeeperClient(config);
    await expect(client.listMessages('same-chat', { accountID: 'account-a' })).rejects.toThrow(/outside the requested account/i);
  });

  it('rejects messages whose chat ID does not match the request', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ items: [{ id: 'message', chatID: 'other-chat', accountID: 'account-a' }] }), { status: 200 })));
    const client = new BeeperClient(config);
    await expect(client.listMessages('same-chat', { accountID: 'account-a' })).rejects.toThrow(/outside the requested chat/i);
  });
});

describe('BeeperClient safe errors and configuration', () => {
  it('rejects a blank server instead of silently selecting a personal or implicit server', () => {
    expect(() => new BeeperClient({ baseUrl: ' ', token: 'token' }))
      .toThrowError(/server URL is required/i);
  });

  it('redacts credentials, response bodies, and token-bearing URLs', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(
      'private response body secret-token',
      { status: 401, statusText: 'Unauthorized' },
    )));
    const client = new BeeperClient({ baseUrl: 'https://beeper.example.test/?access_token=secret-token', token: 'secret-token' });

    const error = await client.getInfo().catch(value => value);
    expect(error).toBeInstanceOf(BeeperApiError);
    expect(error.kind).toBe('unauthorized');
    expect(error.message).not.toContain('secret-token');
    expect(error.message).not.toContain('private response body');
    expect(error.message).not.toContain('access_token');
  });

  it('classifies an aborted request as a timeout without leaking details', async () => {
    vi.stubGlobal('fetch', vi.fn((_url, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    })));
    const client = new BeeperClient({ ...config, timeoutMs: 1 });

    const error = await client.getInfo().catch(value => value);
    expect(error).toBeInstanceOf(BeeperApiError);
    expect(error.kind).toBe('timeout');
    expect(error.message).not.toContain('secret-token');
  });
});
