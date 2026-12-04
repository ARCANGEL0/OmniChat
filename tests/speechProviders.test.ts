import { afterEach, describe, expect, it, vi } from 'vitest';
import { SPEECH_PROVIDERS, type SpeechSettings } from '../src/services/speech/providers';
import { transcribe } from '../src/services/speech';

const wav = new Blob([new Uint8Array(44)], { type: 'audio/wav' });
const settings = (provider: SpeechSettings['provider'], overrides: Partial<SpeechSettings> = {}): SpeechSettings => ({
  provider,
  baseUrl: 'https://provider.example/transcribe',
  token: 'secret-token',
  model: 'default-model',
  language: '',
  ...overrides,
});

afterEach(() => vi.unstubAllGlobals());

describe('speech provider catalog', () => {
  it('includes the expected providers and ArcxAPI public preset', () => {
    expect(SPEECH_PROVIDERS.map(provider => provider.id)).toEqual(expect.arrayContaining([
      'openai', 'groq', 'deepgram', 'elevenlabs', 'mistral', 'together',
      'huggingface', 'lemonfox', 'assemblyai', 'gladia', 'speechmatics', 'arcxapi', 'custom',
    ]));
    expect(SPEECH_PROVIDERS.find(provider => provider.id === 'arcxapi')).toMatchObject({
      label: 'ArcxAPI', baseUrl: 'https://api.arcangelo.net/stt', defaultModel: 'g2-stt',
    });
  });

  it('sends ArcxAPI an OpenAI-compatible WAV form with its default model', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ text: 'Hello' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const config = settings('arcxapi', { baseUrl: 'https://api.arcangelo.net/stt', model: '' });
    await expect(transcribe(wav, config)).resolves.toBe('Hello');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.arcangelo.net/stt');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer secret-token');
    const form = init.body as FormData;
    expect(form.get('model')).toBe('g2-stt');
    expect(form.get('file')).toBeInstanceOf(Blob);
  });

  it('supports custom OpenAI-compatible endpoints without mandatory auth', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ text: ' Custom transcript ' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(transcribe(wav, settings('custom', { token: '' }))).resolves.toBe('Custom transcript');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://provider.example/transcribe');
    expect(init.headers.Authorization).toBeUndefined();
    expect(init.body).toBeInstanceOf(FormData);
  });

  it('uses Deepgram token auth and language detection', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ results: { channels: [{ alternatives: [{ transcript: 'Deepgram text' }] }] } }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(transcribe(wav, settings('deepgram', { baseUrl: 'https://api.deepgram.com/v1/listen', model: 'nova-3' }))).resolves.toBe('Deepgram text');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain('https://api.deepgram.com/v1/listen?');
    expect(url).toContain('model=nova-3');
    expect(url).toContain('detect_language=true');
    expect(init.headers.Authorization).toBe('Token secret-token');
    expect(init.headers['Content-Type']).toBe('audio/wav');
  });

  it('handles AssemblyAI upload, queued job, and polling', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ upload_url: 'https://assembly.example/audio' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'job-1' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: 'completed', text: 'Queued text' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(transcribe(wav, settings('assemblyai', { baseUrl: 'https://api.assemblyai.com', model: 'universal' }))).resolves.toBe('Queued text');
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[2][0]).toBe('https://api.assemblyai.com/v2/transcript/job-1');
  });

  it('redacts credentials and response bodies from provider failures', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('secret-token private response', { status: 401 })));
    const error = await transcribe(wav, settings('openai')).catch(value => value);
    expect(error.message).not.toContain('secret-token');
    expect(error.message).not.toContain('private response');
  });

  it('classifies request timeouts', async () => {
    vi.stubGlobal('fetch', vi.fn((_url, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    })));
    const error = await transcribe(wav, settings('openai', { timeoutMs: 1 })).catch(value => value);
    expect(error.message).toMatch(/timed out/i);
  });
});
