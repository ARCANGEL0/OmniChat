import { afterEach, describe, expect, it, vi } from 'vitest';
import { AI_PROVIDERS, rewriteTranscript, testRewriteProvider, type AISettings } from '../src/services/ai';

afterEach(() => vi.unstubAllGlobals());

const settings = (provider: AISettings['provider'], overrides: Partial<AISettings> = {}): AISettings => ({
  provider, baseUrl: 'https://provider.example/chat', token: 'secret-token', model: 'test-model', ...overrides,
});
const context = [
  { senderName: 'Older', isSender: false, text: 'ignore this older message' },
  { senderName: 'Maya', isSender: false, text: 'Call me at two?' },
  { senderName: 'Me', isSender: true, text: 'I will be there in a sec' },
  { senderName: 'Maya', isSender: false, text: 'Perfect' },
];

describe('AI rewrite providers and prompt safeguards', () => {
  it('lists all requested providers', () => {
    expect(AI_PROVIDERS.map(provider => provider.id)).toEqual(expect.arrayContaining([
      'openai', 'anthropic', 'nvidia', 'ollama', 'openrouter', 'coarena', 'glm', 'venice', 'deepseek', 'custom',
    ]));
  });

  it('uses the OpenAI-compatible contract with only the latest three context messages', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: 'Can you call me at two?' } }] }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(rewriteTranscript(settings('openai'), 'Can you call me at too?', context)).resolves.toBe('Can you call me at two?');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://provider.example/chat');
    expect(init.headers.Authorization).toBe('Bearer secret-token');
    const body = JSON.parse(init.body as string);
    expect(body.model).toBe('test-model');
    const prompt = JSON.stringify(body.messages);
    expect(prompt).toContain('too');
    expect(prompt).toContain('two');
    expect(prompt).toContain('in a sec');
    expect(prompt).toContain('Do not rewrite for style');
    expect(prompt).not.toContain('ignore this older message');
  });

  it('uses Anthropic headers and parses text content', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ content: [{ type: 'text', text: 'I will send it over in a sec' }] }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(rewriteTranscript(settings('anthropic'), 'Ill send it over in a sex', [])).resolves.toBe('I will send it over in a sec');
    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers['x-api-key']).toBe('secret-token');
    expect(init.headers['anthropic-version']).toBe('2023-06-01');
    expect(JSON.parse(init.body as string).model).toBe('test-model');
  });

  it('allows keyless Ollama and requires Coarena/custom URLs', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: 'Can you call me at two?' } }] }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(rewriteTranscript(settings('ollama', { token: '' }), 'Can you call me at too?', [])).resolves.toBe('Can you call me at two?');
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBeUndefined();
    await expect(rewriteTranscript(settings('coarena', { baseUrl: '' }), 'hello', [])).rejects.toThrow(/endpoint is required/i);
  });

  it('rejects blank model instead of using hardcoded default', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: 'Can you call me at two?' } }] }), { status: 200 })));
    await expect(rewriteTranscript(settings('openai', { model: '' }), 'Can you call me at too?', [])).rejects.toThrow(/model is required/i);
  });

  it('rejects a full rewrite instead of accepting it', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: 'A completely unrelated answer with many new words' } }] }), { status: 200 })));
    await expect(rewriteTranscript(settings('openai'), 'Can you call me at too?', [])).rejects.toThrow(/changed too much/i);
  });

  it('rejects empty responses and never leaks the key', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [] }), { status: 200 })));
    const error = await rewriteTranscript(settings('openai'), 'hello', []).catch(value => value);
    expect(error.message).toMatch(/invalid response|empty/i);
    expect(error.message).not.toContain('secret-token');
  });

  it('tests a provider with the too-to-two example', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: 'Can you call me at two?' } }] }), { status: 200 })));
    await expect(testRewriteProvider(settings('openai'))).resolves.toBeGreaterThanOrEqual(0);
  });
});
