import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@evenrealities/even_hub_sdk', () => ({
  waitForEvenAppBridge: vi.fn().mockRejectedValue(new Error('No native bridge in unit test')),
}));
import { getConfig, updateApiConfig, updateConfig, updateSpeechApiConfig, updateRewriteApiConfig, getRewriteApiConfig, clearRewriteApiConfig } from '../src/services/config';

beforeEach(() => localStorage.clear());

describe('serialized configuration updates', () => {
  it('preserves route, Beeper, and speech credentials across concurrent writes', async () => {
    const beeper = updateApiConfig('https://beeper.example', 'beeper-token');
    const route = updateConfig(async config => {
      await new Promise(resolve => setTimeout(resolve, 20));
      config.route = { name: 'chats', accountID: 'account-a', archived: false };
    });
    const speech = updateSpeechApiConfig('https://speech.example', 'speech-token', 'model-a', 'arcxapi', 'en');
    await Promise.all([beeper, route, speech]);

    const config = await getConfig();
    expect(config.apiBaseUrl).toBe('https://beeper.example');
    expect(config.apiToken).toBe('beeper-token');
    expect(config.route).toEqual({ name: 'chats', accountID: 'account-a', archived: false });
    expect(config.speechApiBaseUrl).toBe('https://speech.example');
    expect(config.speechApiToken).toBe('speech-token');
    expect(config.speechApiProvider).toBe('arcxapi');
    expect(config.speechApiLanguage).toBe('en');
  });

  it('stores and clears AI rewrite settings independently of STT settings', async () => {
    await updateApiConfig('https://beeper.example', 'beeper-token');
    await updateSpeechApiConfig('https://speech.example', 'speech-token', 'model-a', 'arcxapi', 'en');
    await updateRewriteApiConfig({ provider: 'anthropic', baseUrl: 'https://ai.example/messages', token: 'ai-token', model: 'claude-haiku-5-5' });
    expect(await getRewriteApiConfig()).toEqual({ provider: 'anthropic', baseUrl: 'https://ai.example/messages', token: 'ai-token', model: 'claude-haiku-5-5' });
    await clearRewriteApiConfig();
    expect(await getRewriteApiConfig()).toBeNull();
    expect((await getConfig()).apiToken).toBe('beeper-token');
    expect((await getConfig()).speechApiToken).toBe('speech-token');
  });

  it('falls back to browser storage when the production bridge is unavailable', async () => {
    vi.stubEnv('DEV', false);
    await updateApiConfig('https://beeper.example', 'production-token');
    expect((await getConfig()).apiToken).toBe('production-token');
    vi.unstubAllEnvs();
  });

  it('continues processing later updates after a rejected mutation', async () => {
    await expect(updateConfig(() => { throw new Error('failed write'); })).rejects.toThrow('failed write');
    await updateApiConfig('https://beeper.example', 'next-token');
    expect((await getConfig()).apiToken).toBe('next-token');
  });
});
