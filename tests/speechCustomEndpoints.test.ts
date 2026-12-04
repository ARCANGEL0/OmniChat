import { afterEach, describe, expect, it, vi } from 'vitest';
import { transcribe } from '../src/services/speech';
import type { SpeechSettings } from '../src/services/speech/providers';

const wav = new Blob([new Uint8Array(44)], { type: 'audio/wav' });
const custom = 'https://relay.example/custom-provider';
const settings = (provider: SpeechSettings['provider']): SpeechSettings => ({ provider, baseUrl: custom, token: 'secret', model: '', language: '' });
afterEach(() => vi.unstubAllGlobals());

describe('provider-specific custom endpoints', () => {
  it('uses the edited Deepgram URL', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ results: { channels: [{ alternatives: [{ transcript: 'ok' }] }] } })));
    vi.stubGlobal('fetch', fetchMock);
    await transcribe(wav, settings('deepgram'));
    expect(String(fetchMock.mock.calls[0][0]).startsWith(`${custom}?`)).toBe(true);
  });

  it('uses the edited ElevenLabs URL', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ text: 'ok' })));
    vi.stubGlobal('fetch', fetchMock);
    await transcribe(wav, settings('elevenlabs'));
    expect(fetchMock.mock.calls[0][0]).toBe(custom);
  });

  it('uses the edited Hugging Face base URL', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ text: 'ok' })));
    vi.stubGlobal('fetch', fetchMock);
    await transcribe(wav, settings('huggingface'));
    expect(String(fetchMock.mock.calls[0][0]).startsWith(`${custom}/`)).toBe(true);
  });

  it('uses the edited AssemblyAI upload, job, and polling URLs', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ upload_url: 'https://assets.example/audio' })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'job-1' })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: 'completed', text: 'ok' })));
    vi.stubGlobal('fetch', fetchMock);
    await transcribe(wav, settings('assemblyai'));
    expect(fetchMock.mock.calls.map(call => call[0])).toEqual([`${custom}/v2/upload`, `${custom}/v2/transcript`, `${custom}/v2/transcript/job-1`]);
  });

  it('uses the edited Gladia upload, job, and polling URLs', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ audio_url: 'https://assets.example/audio' })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'job-1' })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: 'done', result: { transcription: { full_transcript: 'ok' } } })));
    vi.stubGlobal('fetch', fetchMock);
    await transcribe(wav, settings('gladia'));
    expect(fetchMock.mock.calls.map(call => call[0])).toEqual([`${custom}/v2/upload`, `${custom}/v2/pre-recorded`, `${custom}/v2/pre-recorded/job-1`]);
  });

  it('uses the edited Speechmatics job and transcript URLs', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'job-1' })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ job: { status: 'done' } })))
      .mockResolvedValueOnce(new Response('ok'));
    vi.stubGlobal('fetch', fetchMock);
    await transcribe(wav, settings('speechmatics'));
    expect(fetchMock.mock.calls.map(call => call[0])).toEqual([custom, `${custom}/job-1`, `${custom}/job-1/transcript?format=txt`]);
  });
});
