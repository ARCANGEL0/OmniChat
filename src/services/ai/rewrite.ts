import { SpeechError } from '../speech/errors';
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

async function complete(settings: AISettings, transcript: string, context: RewriteContextMessage[]): Promise<string> {
  const prompt = promptFor(transcript, context);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (settings.token.trim()) headers.Authorization = `Bearer ${settings.token.trim()}`;
  let body: Record<string, unknown>;
  if (settings.provider === 'anthropic') {
    headers['x-api-key'] = settings.token.trim();
    headers['anthropic-version'] = '2023-06-01';
    delete headers.Authorization;
    body = { model: modelFor(settings), max_tokens: 512, system: prompt.system, messages: [{ role: 'user', content: prompt.user }] };
  } else {
    body = { model: modelFor(settings), messages: [{ role: 'system', content: prompt.system }, { role: 'user', content: prompt.user }], temperature: 0.1, max_tokens: 512 };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), settings.timeoutMs ?? 45_000);
  try {
    const response = await fetch(settings.baseUrl, { method: 'POST', headers, body: JSON.stringify(body), signal: controller.signal });
    if (!response.ok) {
      await response.arrayBuffer().catch(() => undefined);
      if (response.status === 401 || response.status === 403) throw new SpeechError('AI provider rejected the API key', response.status);
      throw new SpeechError(`AI provider request failed with status ${response.status}`, response.status);
    }
    const result = await response.json() as any;
    const text = settings.provider === 'anthropic'
      ? (Array.isArray(result.content) ? result.content.filter((part: any) => part?.type === 'text').map((part: any) => part.text).join('') : '')
      : result.choices?.[0]?.message?.content;
    if (typeof text === 'string') return text;
    if (Array.isArray(text)) return text.map((part: any) => typeof part === 'string' ? part : part?.text ?? '').join('');
    throw new SpeechError('AI provider returned an invalid response');
  } catch (error) {
    if (error instanceof SpeechError) throw error;
    if (controller.signal.aborted) throw new SpeechError('AI provider request timed out');
    throw new SpeechError('Could not reach the AI provider');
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
  if (!rewritten) throw new SpeechError('AI provider returned an empty response');
  const distance = editDistance(transcript, rewritten);
  if (distance / Math.max(normalized(transcript).length, normalized(rewritten).length, 1) > 0.65) {
    throw new SpeechError('AI changed too much of the transcript');
  }
  return rewritten;
}

export async function testRewriteProvider(settings: AISettings): Promise<number> {
  const started = Date.now();
  await rewriteTranscript(settings, 'Can you call me at too?', []);
  return Date.now() - started;
}
