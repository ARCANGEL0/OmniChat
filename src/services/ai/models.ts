import { SpeechError } from '../speech/errors';
import { netFetch } from '../netFetch';
import type { AISettings } from './providers';

export function modelsUrlFor(settings: AISettings): string {
  const base = settings.baseUrl.trim();
  if (!base) throw new SpeechError('AI endpoint is required for model discovery');

  if (settings.provider === 'anthropic') {
    return base.replace(/\/v1\/messages\/?$/, '/v1/models');
  }

  // OpenAI-compatible: replace /chat/completions with /models
  return base.replace(/\/chat\/completions\/?$/, '/models');
}

export async function listAIModels(settings: AISettings): Promise<string[]> {
  const url = modelsUrlFor(settings);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };

  if (settings.provider === 'anthropic') {
    if (settings.token.trim()) headers['x-api-key'] = settings.token.trim();
    headers['anthropic-version'] = '2023-06-01';
  } else if (settings.provider === 'ollama') {
    // Ollama is keyless — no auth header
  } else if (settings.token.trim()) {
    headers.Authorization = `Bearer ${settings.token.trim()}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), settings.timeoutMs ?? 15_000);
  try {
    const response = await netFetch(url, { headers, signal: controller.signal });
    if (!response.ok) {
      await response.arrayBuffer().catch(() => undefined);
      throw new SpeechError(`Model list failed with status ${response.status}`, response.status);
    }
    const result = await response.json() as any;

    // OpenAI / Anthropic: { data: [{ id }] }
    if (Array.isArray(result.data)) {
      return result.data.filter((m: any) => m.id).map((m: any) => String(m.id));
    }
    // Ollama: { models: [{ name }] }
    if (Array.isArray(result.models)) {
      return result.models.filter((m: any) => m.name).map((m: any) => String(m.name));
    }
    // Bare array: [{ id }]
    if (Array.isArray(result)) {
      return result.filter((m: any) => m.id).map((m: any) => String(m.id));
    }
    return [];
  } catch (error) {
    if (error instanceof SpeechError) throw error;
    if (controller.signal.aborted) throw new SpeechError('Model discovery timed out');
    throw new SpeechError('Could not reach the AI provider for model discovery');
  } finally {
    clearTimeout(timer);
  }
}
