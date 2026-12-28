// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { rewriteTranscript, testRewriteProvider, type AISettings } from '../src/services/ai';

afterEach(() => vi.unstubAllGlobals());

const openrouter = (model: string, overrides: Partial<AISettings> = {}): AISettings => ({
  provider: 'openrouter', baseUrl: 'https://openrouter.ai/api/v1/chat/completions', token: 'sk-or-secret', model, ...overrides,
});
const context = [
  { senderName: 'Maya', isSender: false, text: 'Are you coming to the thing tonight? We start at eight but people will drift in later.' },
  { senderName: 'Me', isSender: true, text: 'Probably, depends on the train' },
  { senderName: 'Maya', isSender: false, text: 'Let me know when you are on your way' },
];
const transcript = 'Ill be on the train at seven so I should get their by ate';
const corrected = "I'll be on the train at seven so I should get there by eight";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/**
 * Emulates OpenRouter's documented behaviour for a free model with mandatory reasoning
 * (for example z-ai/glm-5.3:free, default effort "max"): reasoning tokens count against
 * max_tokens, and when the budget is spent on reasoning the reply is HTTP 200 with
 * finish_reason "length" and empty content. The short Test connection prompt needs little
 * reasoning; a real voice note with three context messages needs more.
 */
function reasoningModel(reasoningNeeded: number) {
  return vi.fn(async (_url: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string);
    const limit = Number(body.max_tokens ?? 0);
    const reasoningCap = Number(body.reasoning?.max_tokens ?? Infinity);
    const reasoningUsed = Math.min(reasoningNeeded, reasoningCap, limit);
    const remaining = limit - reasoningUsed;
    if (remaining < 40) {
      return json({ choices: [{ finish_reason: 'length', message: { role: 'assistant', content: '', reasoning: 'The user wants me to fix...' } }],
        usage: { completion_tokens: limit, completion_tokens_details: { reasoning_tokens: reasoningUsed } } });
    }
    return json({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: corrected } }] });
  });
}

describe('OpenRouter free models', () => {
  it('leaves room for the answer when a reasoning model thinks for longer than 512 tokens', async () => {
    const fetchMock = reasoningModel(900);
    vi.stubGlobal('fetch', fetchMock);
    await expect(rewriteTranscript(openrouter('z-ai/glm-5.3:free'), transcript, context)).resolves.toBe(corrected);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(body.reasoning.max_tokens).toBeLessThan(body.max_tokens);
    expect(body.reasoning.exclude).toBe(true);
  });

  it('sends the :free model id and the openrouter/free router id verbatim', async () => {
    const fetchMock = vi.fn(async () => json({ choices: [{ message: { content: corrected } }] }));
    vi.stubGlobal('fetch', fetchMock);
    await rewriteTranscript(openrouter('  meta-llama/llama-3.3-70b-instruct:free '), transcript, context);
    await rewriteTranscript(openrouter('openrouter/free'), transcript, context);
    expect(fetchMock.mock.calls[0][0]).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string).model).toBe('meta-llama/llama-3.3-70b-instruct:free');
    expect(JSON.parse((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].body as string).model).toBe('openrouter/free');
  });

  it('does not send OpenRouter-only reasoning options to other OpenAI-compatible providers', async () => {
    const fetchMock = vi.fn(async () => json({ choices: [{ message: { content: corrected } }] }));
    vi.stubGlobal('fetch', fetchMock);
    await rewriteTranscript({ ...openrouter('gpt-4o-mini'), provider: 'openai', baseUrl: 'https://api.openai.com/v1/chat/completions' }, transcript, context);
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body.reasoning).toBeUndefined();
  });

  it('explains a reply that spent its whole budget on reasoning', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ choices: [{ finish_reason: 'length', message: { content: null, reasoning: 'thinking...' } }] })));
    const error = await rewriteTranscript(openrouter('z-ai/glm-5.3:free'), transcript, context).catch(value => value);
    expect(error.message).toMatch(/ran out of tokens/i);
    expect(error.hint).toBe('model ran out of tokens');
  });

  it('explains a reply with no text', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ choices: [{ finish_reason: 'stop', message: { content: null } }] })));
    const error = await rewriteTranscript(openrouter('openrouter/free'), transcript, context).catch(value => value);
    expect(error.hint).toBe('model returned no text');
  });

  it('treats an error object inside an HTTP 200 reply as a failure', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({
      error: { code: 429, message: 'z-ai/glm-5.3:free is temporarily rate-limited upstream. sk-or-secret', metadata: { error_type: 'rate_limit' } },
      choices: [{ finish_reason: 'error', message: { content: '' } }],
    })));
    const error = await rewriteTranscript(openrouter('z-ai/glm-5.3:free'), transcript, context).catch(value => value);
    expect(error.hint).toBe('rate limited');
    expect(error.message).not.toContain('sk-or-secret');
    expect(error.message).not.toContain('temporarily');
  });

  it.each([
    [429, 'rate limited'],
    [404, 'model not found'],
    [402, 'no credits'],
    [401, 'API key rejected'],
    [400, 'request rejected'],
    [503, 'provider unavailable'],
  ])('names HTTP %i as %s without echoing the body', async (status, hint) => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ error: { code: status, message: 'upstream detail sk-or-secret' } }, status)));
    const error = await rewriteTranscript(openrouter('openrouter/free'), transcript, context).catch(value => value);
    expect(error.hint).toBe(hint);
    expect(error.message).not.toContain('sk-or-secret');
    expect(error.message).not.toContain('upstream detail');
  });

  it('strips inline <think> blocks some free models put in content', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ choices: [{ message: { content: `<think>\nThe user said "their" but means "there".\n</think>\n\n${corrected}` } }] })));
    await expect(rewriteTranscript(openrouter('openrouter/free'), transcript, context)).resolves.toBe(corrected);
  });

  it('labels the guard that rejects a reply which answers instead of correcting', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ choices: [{ message: { content: 'Sure! Have a safe trip and see you tonight, Maya will be glad.' } }] })));
    const error = await rewriteTranscript(openrouter('openrouter/free'), transcript, context).catch(value => value);
    expect(error.hint).toBe('AI changed too much');
  });

  it('Test connection exercises the same request as a real rewrite', async () => {
    const fetchMock = reasoningModel(900);
    vi.stubGlobal('fetch', fetchMock);
    await testRewriteProvider(openrouter('z-ai/glm-5.3:free')).catch(() => undefined);
    await rewriteTranscript(openrouter('z-ai/glm-5.3:free'), transcript, context).catch(() => undefined);
    const [testBody, realBody] = fetchMock.mock.calls.map(call => JSON.parse(call[1].body as string));
    const { messages: _a, ...testRest } = testBody;
    const { messages: _b, ...realRest } = realBody;
    expect(realRest).toEqual(testRest);
  });
});
