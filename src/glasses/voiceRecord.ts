// Tapping the mic turns the input container into a recorder: a running MM:SS and a level history
// in block glyphs (U+2581..U+2588, the same set the Volume Meter app uses) that scrolls in from
// the right and starts out full of the lowest block. PCM comes from the glasses mic through the
// EvenHub audioEvent (16 kHz mono 16-bit LE). The second tap opens the send-or-transcribe screen
// in GlassesUI; this file only does capture, metering and the Ogg encoding.

import wasmUrl from './opus/libopus-encoder.wasm.wasm?url';

export type RecState = 'idle' | 'recording' | 'choose' | 'transcribing' | 'review' | 'sending';

const SAMPLE_RATE = 16_000;
const LEVEL_GLYPHS = '▁▂▃▄▅▆▇█';
const LEVEL_STEPS = LEVEL_GLYPHS.length - 1;
const LEVELS_KEPT = 64;
const TICK_MS = 125;

interface Take {
  chunks: Uint8Array[];
  bytes: number;
  levels: number[];
  peak: number; // loudest chunk since the last level slot, 0..1
  startedAt: number;
  heldSeconds: number;
}

const emptyTake = (): Take => ({ chunks: [], bytes: 0, levels: [], peak: 0, startedAt: 0, heldSeconds: 0 });

let state: RecState = 'idle';
let take = emptyTake();
let ticker: ReturnType<typeof setInterval> | undefined;

export function recGetState(): RecState {
  return state;
}

export function recSetState(next: RecState): void {
  state = next;
}

function elapsedSeconds(): number {
  return take.startedAt ? Math.max(0, Math.floor((Date.now() - take.startedAt) / 1000)) : 0;
}

/** Counts up while recording; after that it shows the length at the moment capture stopped. */
export function recSeconds(): number {
  return state === 'recording' ? elapsedSeconds() : take.heldSeconds;
}

export function recBytes(): number {
  return take.bytes;
}

export function recChunks(): Uint8Array[] {
  return take.chunks;
}

export function recHasAudio(): boolean {
  return take.chunks.length > 0;
}

const twoDigits = (value: number) => String(value).padStart(2, '0');

export function fmtMMSS(seconds: number): string {
  return `${twoDigits(Math.floor(seconds / 60))}:${twoDigits(Math.floor(seconds % 60))}`;
}

// Chunks can start at any byte offset, so read the int16 samples through a DataView.
const int16View = (pcm: Uint8Array) => new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength);

// Reading every sample of a long chunk is wasted work for a meter, so cap it near 512.
function rootMeanSquare(pcm: Uint8Array): number {
  const view = int16View(pcm);
  const sampleCount = Math.floor(pcm.byteLength / 2);
  const stride = Math.max(1, Math.floor(sampleCount / 512));
  let squares = 0;
  let read = 0;
  for (let index = 0; index < sampleCount; index += stride) {
    const sample = view.getInt16(index * 2, true);
    squares += sample * sample;
    read += 1;
  }
  return read ? Math.sqrt(squares / read) : 0;
}

const METER_OFFSET_DB = 85.4; // added to dBFS to land on the Volume Meter app's scale
const QUIET_DB = 45;
const LOUD_DB = 90;

/** Level of one PCM chunk from 0 to 1, calibrated like the Volume Meter app: ~45 dB is 0, ~90 dB is 1. */
export function pcmLevel(pcm: Uint8Array): number {
  // Silence gives -Infinity here, which the clamp turns into 0.
  const decibels = 20 * Math.log10(rootMeanSquare(pcm) / 32768) + METER_OFFSET_DB;
  return Math.min(1, Math.max(0, (decibels - QUIET_DB) / (LOUD_DB - QUIET_DB)));
}

/** e.g. "00:07 ▁▁▂▃▂▁▁" for the input container. */
export function recBarLine(width = 30): string {
  const recent = take.levels.slice(-width);
  const padding = LEVEL_GLYPHS[0].repeat(Math.max(0, width - recent.length));
  return `${fmtMMSS(recSeconds())} ${padding}${recent.map(level => LEVEL_GLYPHS[level]).join('')}`;
}

function addLevelSlot(): void {
  take.levels.push(Math.min(LEVEL_STEPS, Math.round(take.peak * LEVEL_STEPS)));
  if (take.levels.length > LEVELS_KEPT) take.levels = take.levels.slice(-LEVELS_KEPT);
  take.peak *= 0.6; // a single loud chunk fades over a few slots instead of holding the bar up
}

function stopTicker(): void {
  if (ticker) clearInterval(ticker);
  ticker = undefined;
}

/** Starts a fresh recording. `tick` runs eight times a second, right after each new level slot. */
export function recStart(tick: () => void): void {
  stopTicker();
  take = { ...emptyTake(), startedAt: Date.now() };
  state = 'recording';
  ticker = setInterval(() => {
    if (state !== 'recording') return;
    addLevelSlot();
    tick();
  }, TICK_MS);
}

export function recAddChunk(pcm: Uint8Array): void {
  if (state !== 'recording') return;
  take.chunks.push(pcm);
  take.bytes += pcm.length;
  take.peak = Math.max(take.peak, pcmLevel(pcm));
}

/** Stops capture but keeps the audio, since the choose and review screens still need it. */
export function recHalt(): void {
  stopTicker();
  take.heldSeconds = elapsedSeconds();
}

export function recReset(): void {
  stopTicker();
  take = emptyTake();
  state = 'idle';
}

/** The whole recording as one buffer, in the mic's format. */
export function recMergePcm(): Uint8Array {
  const pcm = new Uint8Array(take.bytes);
  let offset = 0;
  for (const chunk of take.chunks) {
    pcm.set(chunk, offset);
    offset += chunk.length;
  }
  return pcm;
}

// Ogg/Opus is the WhatsApp voice-note format. The opus-encdec wasm glue (MIT) sits in
// src/glasses/opus/ as a static module whose UMD wrapper we patched once, so Emscripten's Module
// reads globalThis.__OPUS_MOD__. We fill that with the wasm bytes before importing the glue, so it
// never fetches anything itself and nothing gets eval'd.
type OpusCodec = { lib: any; OggOpusEncoder: any };
type OggPage = { page: Uint8Array<ArrayBuffer> };

let codec: Promise<OpusCodec> | undefined;

function loadCodec(): Promise<OpusCodec> {
  codec ??= startCodec().catch(error => {
    codec = undefined; // the next voice note tries again
    throw error;
  });
  return codec;
}

async function startCodec(): Promise<OpusCodec> {
  const wasmBinary = new Uint8Array(await (await fetch(wasmUrl)).arrayBuffer());
  const scope = globalThis as any;
  scope.__OPUS_MOD__ = { wasmBinary };
  try {
    const lib = (await import('./opus/libopus-encoder.js')).default;
    const { OggOpusEncoder } = await import('./opus/oggOpusEncoder.js');
    if (!lib || !OggOpusEncoder) throw new Error('Opus encoder did not load');
    if (!lib.isReady) await whenReady(lib);
    return { lib, OggOpusEncoder };
  } finally {
    delete scope.__OPUS_MOD__;
  }
}

function whenReady(lib: any): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Opus encoder did not start within 5 s')), 5000);
    lib.onready = () => {
      clearTimeout(timeout);
      resolve();
    };
  });
}

const ENCODER_OPTIONS = {
  encoderApplication: 2048, // VoIP, which is what WhatsApp uses for voice notes
  // Encode at the mic's own 16 kHz: no pointless resample up to 48k, and the
  // bytes saved go into the bitrate instead.
  encoderSampleRate: SAMPLE_RATE,
  originalSampleRate: SAMPLE_RATE,
  numberOfChannels: 1,
  encoderFrameSize: 20,
  maxFramesPerPage: 40,
  encoderBitRate: 32_000,
};

// The encoder sizes a scratch buffer from its first input, so feed it a second at a time.
const FEED_SAMPLES = SAMPLE_RATE;

function toFloatSamples(pcm: Uint8Array): Float32Array {
  const view = int16View(pcm);
  const samples = new Float32Array(Math.floor(pcm.byteLength / 2));
  for (let index = 0; index < samples.length; index++) samples[index] = view.getInt16(index * 2, true) / 32768;
  return samples;
}

const pageBytes = (pages: OggPage[] = []) => pages.map(entry => entry.page);

/** 16 kHz mono int16 PCM in, Ogg/Opus voice note out (wideband, 32 kbps). */
export async function pcmToOggOpusBlob(pcm: Uint8Array): Promise<Blob> {
  const { lib, OggOpusEncoder } = await loadCodec();
  const encoder = new OggOpusEncoder(ENCODER_OPTIONS, lib);
  const pages: Uint8Array<ArrayBuffer>[] = [];
  try {
    pages.push(encoder.generateIdPage().page, encoder.generateCommentPage().page);
    const samples = toFloatSamples(pcm);
    for (let start = 0; start < samples.length; start += FEED_SAMPLES) {
      pages.push(...pageBytes(encoder.encode([samples.subarray(start, start + FEED_SAMPLES)])));
    }
    pages.push(...pageBytes(encoder.encodeFinalFrame()));
  } finally {
    encoder.destroy();
  }
  return new Blob(pages, { type: 'audio/ogg; codecs=opus' });
}

export function blobToBase64(blob: Blob): Promise<string> {
  const reader = new FileReader();
  const encoded = new Promise<string>((resolve, reject) => {
    reader.onload = () => {
      const dataUrl = String(reader.result);
      resolve(dataUrl.slice(dataUrl.indexOf(',') + 1)); // drop the "data:...;base64," prefix
    };
    reader.onerror = () => reject(new Error('Could not read the voice note'));
  });
  reader.readAsDataURL(blob);
  return encoded;
}
