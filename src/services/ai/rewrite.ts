import { SpeechError } from '../speech/errors';
import { netFetch } from '../netFetch';
import { modelFor, type AISettings } from './providers';

export interface RewriteContextMessage {
  senderName: string;
  isSender: boolean;
  text: string;
}

const RULES = `You are a careful speech-transcription editor. Correct only speech-recognition errors: misheard words, homophones, spelling, punctuation, and missing small words. Preserve the speaker's meaning, tone, language, names, slang, order, and brevity. Do not rewrite for style. Do not add facts, answer the message, or explain. Return only the corrected transcript. Examples: "Can you call me at too?" becomes "Can you call me at two?". "Ill send it over in a sex" becomes "I'll send it over in a sec".`;

function promptFor(transcript: string, context: RewriteContextMessage[]): { system: string; user: string } {
  const history = context.length
    ? context.map(message => `${message.isSender ? 'User' : message.senderName}: ${message.text}`).join('\n')
    : '(no previous messages)';
  return {
    system: RULES,
    user: `Recent chat context (latest three messages):\n${history}\n\nCurrent transcription to fix:\n${transcript}`,
  };
}

/**
 * A rewrite failure with a short, glasses-safe reason. `hint` never contains the API key
 * or any text from the provider's response body.
 */
export class AIRewriteError extends SpeechError {
  constructor(message: string, readonly hint: string, status?: number) {
    super(message, status);
    this.name = 'AIRewriteError';
  }
}

// Reasoning models count their thinking against max_tokens. OpenRouter's free models mostly
// have mandatory reasoning (some default to "max" effort, ~95% of the budget), so 512 tokens
// can be spent entirely on thinking and the reply arrives as HTTP 200 with empty content.
const MAX_TOKENS = 512;
const OPENROUTER_MAX_TOKENS = 4096;
const OPENROUTER_REASONING_TOKENS = 1024;

function failureForStatus(status: number): AIRewriteError {
  if (status === 401 || status === 403) return new AIRewriteError('AI provider rejected the API key', 'API key rejected', status);
  if (status === 402) return new AIRewriteError('AI provider account has no credits left', 'no credits', status);
  if (status === 404) return new AIRewriteError('AI model not found; check the model name', 'model not found', status);
  if (status === 408) return new AIRewriteError('AI provider request timed out', 'timed out', status);
  if (status === 429) return new AIRewriteError('AI provider rate limited the request; try again shortly', 'rate limited', status);
  if (status >= 500) return new AIRewriteError(`AI provider is unavailable (status ${status})`, 'provider unavailable', status);
  return new AIRewriteError(`AI provider rejected the request (status ${status})`, 'request rejected', status);
}

function textOf(content: unknown): string | undefined {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map((part: any) => typeof part === 'string' ? part : typeof part?.text === 'string' ? part.text : '').join('');
  return undefined;
}

function withoutThinking(text: string): string {
  return text.replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, '').replace(/^[\s\S]*<\/think(?:ing)?>/i, '');
}

async function complete(settings: AISettings, transcript: string, context: RewriteContextMessage[]): Promise<string> {
  const prompt = promptFor(transcript, context);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (settings.token.trim()) headers.Authorization = `Bearer ${settings.token.trim()}`;
  let body: Record<string, unknown>;
  if (settings.provider === 'anthropic') {
    headers['x-api-key'] = settings.token.trim();
    headers['anthropic-version'] = '2023-06-01';
    delete headers.Authorization;
    body = { model: modelFor(settings), max_tokens: MAX_TOKENS, system: prompt.system, messages: [{ role: 'user', content: prompt.user }] };
  } else {
    body = { model: modelFor(settings), messages: [{ role: 'system', content: prompt.system }, { role: 'user', content: prompt.user }], temperature: 0.1, max_tokens: MAX_TOKENS };
    if (settings.provider === 'openrouter') {
      // reasoning.max_tokens is OpenRouter's portable cap: models that only take an effort
      // level get one derived from it. exclude keeps the thinking out of the reply.
      body.max_tokens = OPENROUTER_MAX_TOKENS;
      body.reasoning = { max_tokens: OPENROUTER_REASONING_TOKENS, exclude: true };
    }
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), settings.timeoutMs ?? 45_000);
  try {
    const response = await netFetch(settings.baseUrl, { method: 'POST', headers, body: JSON.stringify(body), signal: controller.signal });
    if (!response.ok) {
      await response.arrayBuffer().catch(() => undefined);
      throw failureForStatus(response.status);
    }
    const result = await response.json() as any;
    // OpenRouter reports provider errors that interrupt generation as HTTP 200 with an error object.
    if (result?.error) {
      const code = Number(result.error.code);
      throw Number.isInteger(code) && code >= 400 ? failureForStatus(code) : new AIRewriteError('AI provider returned an error', 'provider error');
    }
    const choice = settings.provider === 'anthropic' ? undefined : result?.choices?.[0];
    const raw = settings.provider === 'anthropic'
      ? (Array.isArray(result?.content) ? result.content.filter((part: any) => part?.type === 'text').map((part: any) => part.text).join('') : undefined)
      : textOf(choice?.message?.content);
    const text = raw === undefined ? undefined : withoutThinking(raw);
    if (text?.trim()) return text;
    const stoppedForLength = choice?.finish_reason === 'length' || result?.stop_reason === 'max_tokens';
    if (stoppedForLength) throw new AIRewriteError('AI model ran out of tokens before answering; try a non-reasoning model', 'model ran out of tokens');
    if (text === undefined && settings.provider !== 'anthropic' && !choice) throw new AIRewriteError('AI provider returned an invalid response', 'invalid response');
    throw new AIRewriteError('AI model returned no text', 'model returned no text');
  } catch (error) {
    if (error instanceof SpeechError) throw error;
    if (controller.signal.aborted) throw new AIRewriteError('AI provider request timed out', 'timed out');
    throw new AIRewriteError('Could not reach the AI provider', 'no connection');
  } finally {
    clearTimeout(timer);
  }
}

function normalized(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

function editDistance(a: string, b: string): number {
  const left = normalized(a), right = normalized(b);
  const previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i++) {
    let diagonal = previous[0];
    previous[0] = i;
    for (let j = 1; j <= right.length; j++) {
      const old = previous[j];
      previous[j] = Math.min(previous[j] + 1, previous[j - 1] + 1, diagonal + (left[i - 1] === right[j - 1] ? 0 : 1));
      diagonal = old;
    }
  }
  return previous[right.length];
}

export async function rewriteTranscript(settings: AISettings, transcript: string, context: RewriteContextMessage[]): Promise<string> {
  if (!settings.baseUrl.trim()) throw new SpeechError('AI rewrite endpoint is required');
  if (!transcript.trim()) throw new SpeechError('Transcript is empty');
  const rewritten = (await complete(settings, transcript, context.slice(-3))).trim().replace(/^["']|["']$/g, '');
  if (!rewritten) throw new AIRewriteError('AI model returned no text', 'model returned no text');
  const distance = editDistance(transcript, rewritten);
  if (distance / Math.max(normalized(transcript).length, normalized(rewritten).length, 1) > 0.65) {
    throw new AIRewriteError('AI changed too much of the transcript', 'AI changed too much');
  }
  return rewritten;
}

export async function testRewriteProvider(settings: AISettings): Promise<number> {
  const started = Date.now();
  await rewriteTranscript(settings, 'Can you call me at too?', []);
  return Date.now() - started;
}
