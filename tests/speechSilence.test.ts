import { afterEach, describe, expect, it, vi } from 'vitest';
import { testProvider, transcribePCM } from '../src/services/speech';
import type { SpeechSettings } from '../src/services/speech/providers';

const settings: SpeechSettings = { provider: 'arcxapi', baseUrl: 'https://api.arcangelo.net/stt', token: 'secret', model: 'g2-stt', language: '' };
const pcm = (seconds: number, value: number) => new Int16Array(Math.round(seconds * 16000)).fill(value);

afterEach(() => vi.unstubAllGlobals());

const readBlob = (blob: Blob): Promise<ArrayBuffer> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result as ArrayBuffer);
  reader.onerror = reject;
  reader.readAsArrayBuffer(blob);
});

describe('speech silence handling', () => {
  it('trims leading and trailing silence before sending real speech', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ text: 'Hello' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const audio = new Uint8Array([...pcm(0.8, 0), ...pcm(0.3, 1000), ...pcm(0.5, 0)]);
    await expect(transcribePCM(audio, settings)).resolves.toBe('Hello');
    const form = fetchMock.mock.calls[0][1].body as FormData;
    const wav = form.get('file') as Blob;
    expect(wav.size).toBeLessThan(audio.byteLength);
    expect(wav.size).toBeGreaterThan(44);
    const buffer = await readBlob(wav);
    const samples = new Int16Array(buffer, 44);
    expect(samples.some(sample => Math.abs(sample) >= 1000)).toBe(true);
  });

  it('reports no speech instead of sending an empty recording', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(transcribePCM(pcm(1, 0), settings)).rejects.toThrow(/no speech detected/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports no speech when the provider returns an empty transcript', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ text: '' }), { status: 200 })));
    await expect(transcribePCM(pcm(0.3, 1000), settings)).rejects.toThrow(/no speech detected/i);
  });

  it('uses a non-silent signal for the provider connection test', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ text: 'signal' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(testProvider(settings)).resolves.toBeGreaterThanOrEqual(0);
    const form = fetchMock.mock.calls[0][1].body as FormData;
    const wav = form.get('file') as Blob;
    const buffer = await readBlob(wav);
    const samples = new Int16Array(buffer, 44);
    expect(samples.some(sample => Math.abs(sample) >= 500)).toBe(true);
  });
});
