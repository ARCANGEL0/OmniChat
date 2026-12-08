import { pcmBytesToWav } from '../audio/wav';
import { trimSilence } from './silence';
import { SpeechError } from './errors';
import { modelFor, providerPreset, type SpeechSettings } from './providers';
import { speechCall, speechForm, transcribeOpenAICompatible } from './openAICompatible';

async function json<T>(settings: SpeechSettings, url: string, init: RequestInit): Promise<T> {
  const response = await speechCall(settings, url, init);
  try { return await response.json() as T; }
  catch { throw new SpeechError('Speech provider returned an invalid response'); }
}

async function deepgram(wav: Blob, settings: SpeechSettings): Promise<string> {
  const query = new URLSearchParams({ model: modelFor(settings), smart_format: 'true' });
  if (settings.language) query.set('language', settings.language); else query.set('detect_language', 'true');
  const result = await json<any>(settings, `${settings.baseUrl || providerPreset('deepgram')!.baseUrl}?${query}`, {
    method: 'POST', headers: { Authorization: `Token ${settings.token}`, 'Content-Type': 'audio/wav' }, body: wav,
  });
  return result?.results?.channels?.[0]?.alternatives?.[0]?.transcript ?? '';
}

async function elevenlabs(wav: Blob, settings: SpeechSettings): Promise<string> {
  const result = await json<{ text?: string }>(settings, settings.baseUrl || providerPreset('elevenlabs')!.baseUrl, {
    method: 'POST', headers: { 'xi-api-key': settings.token },
    body: speechForm({ file: wav, model_id: modelFor(settings), language_code: settings.language }),
  });
  return result.text ?? '';
}

async function huggingface(wav: Blob, settings: SpeechSettings): Promise<string> {
  const model = modelFor(settings).split('/').map(encodeURIComponent).join('/');
  const result = await json<{ text?: string }>(settings, `${settings.baseUrl || providerPreset('huggingface')!.baseUrl}/${model}`, {
    method: 'POST', headers: { Authorization: `Bearer ${settings.token}`, 'Content-Type': 'audio/wav' }, body: wav,
  });
  return result.text ?? '';
}

async function assemblyai(wav: Blob, settings: SpeechSettings): Promise<string> {
  const headers = { Authorization: settings.token };
  const base = settings.baseUrl || providerPreset('assemblyai')!.baseUrl;
  const upload = await json<{ upload_url: string }>(settings, `${base}/v2/upload`, { method: 'POST', headers, body: wav });
  const job = await json<{ id: string }>(settings, `${base}/v2/transcript`, {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ audio_url: upload.upload_url, ...(modelFor(settings) ? { speech_model: modelFor(settings) } : {}), ...(settings.language ? { language_code: settings.language } : { language_detection: true }) }),
  });
  return poll(settings, async () => {
    const result = await json<{ status: string; text?: string }>(settings, `${base}/v2/transcript/${job.id}`, { headers });
    if (result.status === 'error') throw new SpeechError('AssemblyAI transcription failed');
    return result.status === 'completed' ? result.text ?? '' : null;
  });
}

async function gladia(wav: Blob, settings: SpeechSettings): Promise<string> {
  const headers = { 'x-gladia-key': settings.token };
  const base = settings.baseUrl || providerPreset('gladia')!.baseUrl;
  const upload = await json<{ audio_url: string }>(settings, `${base}/v2/upload`, { method: 'POST', headers, body: speechForm({ audio: wav }) });
  const job = await json<{ id: string }>(settings, `${base}/v2/pre-recorded`, {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ audio_url: upload.audio_url, ...(settings.language ? { language_config: { languages: [settings.language], code_switching: false } } : {}) }),
  });
  return poll(settings, async () => {
    const result = await json<any>(settings, `${base}/v2/pre-recorded/${job.id}`, { headers });
    if (result.status === 'error') throw new SpeechError('Gladia transcription failed');
    return result.status === 'done' ? result.result?.transcription?.full_transcript ?? '' : null;
  });
}

async function speechmatics(wav: Blob, settings: SpeechSettings): Promise<string> {
  const headers = { Authorization: `Bearer ${settings.token}` };
  const base = settings.baseUrl || providerPreset('speechmatics')!.baseUrl;
  const config = { type: 'transcription', transcription_config: { language: settings.language || 'en', operating_point: modelFor(settings) } };
  const job = await json<{ id: string }>(settings, base, { method: 'POST', headers, body: speechForm({ data_file: wav, config: JSON.stringify(config) }) });
  await poll(settings, async () => {
    const result = await json<any>(settings, `${base}/${job.id}`, { headers });
    if (['rejected', 'deleted'].includes(result?.job?.status)) throw new SpeechError('Speechmatics transcription failed');
    return result?.job?.status === 'done' ? true : null;
  });
  return (await speechCall(settings, `${base}/${job.id}/transcript?format=txt`, { headers })).text();
}

async function poll<T>(settings: SpeechSettings, check: () => Promise<T | null>): Promise<T> {
  const deadline = Date.now() + (settings.timeoutMs ?? 60_000);
  while (Date.now() < deadline) {
    const result = await check();
    if (result !== null) return result;
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new SpeechError('Speech provider request timed out');
}

export async function transcribe(wav: Blob, settings: SpeechSettings): Promise<string> {
  if (!settings.baseUrl.trim() && settings.provider === 'custom') throw new SpeechError('Custom transcription endpoint is required');
  let text: string;
  switch (settings.provider) {
    case 'deepgram': text = await deepgram(wav, settings); break;
    case 'elevenlabs': text = await elevenlabs(wav, settings); break;
    case 'huggingface': text = await huggingface(wav, settings); break;
    case 'assemblyai': text = await assemblyai(wav, settings); break;
    case 'gladia': text = await gladia(wav, settings); break;
    case 'speechmatics': text = await speechmatics(wav, settings); break;
    default: text = await transcribeOpenAICompatible(wav, settings);
  }
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) throw new SpeechError('No speech detected');
  return cleaned;
}

export async function transcribePCM(pcm: Uint8Array, settings: SpeechSettings): Promise<string> {
  const trimmed = trimSilence(pcm);
  if (!trimmed.length) throw new SpeechError('No speech detected');
  return transcribe(pcmBytesToWav(trimmed), settings);
}

export async function testProvider(settings: SpeechSettings): Promise<number> {
  const started = Date.now();
  const tone = new Int16Array(1600).fill(1000);
  await transcribePCM(new Uint8Array(tone.buffer), settings);
  return Date.now() - started;
}

export { SPEECH_PROVIDERS, providerPreset } from './providers';
export type { SpeechProviderId, SpeechProviderPreset, SpeechSettings } from './providers';
