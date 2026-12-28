import { afterEach, describe, expect, it, vi } from 'vitest';
import { netFetch, PROVIDER_ORIGINS, setRemoteFetch } from '../src/services/netFetch';

afterEach(() => setRemoteFetch(undefined));

describe('netFetch', () => {
  it('knows the preset provider origins', () => {
    expect(PROVIDER_ORIGINS).toContain('https://api.openai.com');
    expect(PROVIDER_ORIGINS).toContain('https://openrouter.ai');
    expect(PROVIDER_ORIGINS.every(origin => origin.startsWith('https://'))).toBe(true);
  });

  it('calls preset providers directly even when paired with a Bridge', async () => {
    const direct = vi.fn(async () => new Response('direct'));
    vi.stubGlobal('fetch', direct);
    const remote = vi.fn(async () => new Response('remote'));
    setRemoteFetch(remote);
    await netFetch('https://api.openai.com/v1/audio/transcriptions', { method: 'POST' });
    expect(direct).toHaveBeenCalledOnce();
    expect(remote).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('sends custom and local endpoints through the Bridge', async () => {
    const remote = vi.fn(async () => new Response('remote'));
    setRemoteFetch(remote);
    await netFetch('http://localhost:11434/v1/chat/completions', { method: 'POST' });
    await netFetch('https://stt.my-server.test/transcribe');
    expect(remote.mock.calls.map(call => (call as unknown[])[0])).toEqual(['http://localhost:11434/v1/chat/completions', 'https://stt.my-server.test/transcribe']);
  });

  it('falls back to a direct call without a Bridge', async () => {
    const direct = vi.fn(async () => new Response('direct'));
    vi.stubGlobal('fetch', direct);
    await netFetch('https://stt.my-server.test/transcribe');
    expect(direct).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });
});
