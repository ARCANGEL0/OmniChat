import { SpeechError } from './errors';
import { netFetch } from '../netFetch';
import { modelFor, type SpeechSettings } from './providers';

export function speechForm(fields: Record<string, string | Blob>, fileName = 'voice.wav'): FormData {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value instanceof Blob) form.append(key, value, fileName);
    else if (value) form.append(key, value);
  }
  return form;
}

export async function speechCall(settings: SpeechSettings, url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), settings.timeoutMs ?? 60_000);
  try {
    const response = await netFetch(url, { ...init, signal: controller.signal });
    if (!response.ok) {
      await response.arrayBuffer().catch(() => undefined);
      if (response.status === 401 || response.status === 403) throw new SpeechError('Speech provider rejected the API key', response.status);
      throw new SpeechError(`Speech provider request failed with status ${response.status}`, response.status);
    }
    return response;
  } catch (error) {
    if (error instanceof SpeechError) throw error;
    if (controller.signal.aborted) throw new SpeechError('Speech provider request timed out');
    throw new SpeechError('Could not reach the configured speech provider');
  } finally {
    clearTimeout(timer);
  }
}

export async function transcribeOpenAICompatible(wav: Blob, settings: SpeechSettings): Promise<string> {
  const headers: Record<string, string> = {};
  if (settings.token.trim()) headers.Authorization = `Bearer ${settings.token.trim()}`;
  const response = await speechCall(settings, settings.baseUrl, {
    method: 'POST', headers,
    body: speechForm({ file: wav, model: modelFor(settings), language: settings.language, response_format: 'json' }),
  });
  const result = await response.json() as { text?: string };
  if (typeof result.text !== 'string') throw new SpeechError('Speech provider returned an invalid response');
  return result.text;
}
