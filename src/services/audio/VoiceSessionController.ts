import { pcmLevel } from '../../glasses/voiceRecord';

export type VoiceState = 'idle' | 'starting' | 'recording' | 'recorded' | 'transcribing' | 'rewriting' | 'review' | 'sending' | 'error';
export type VoiceAction = 'audio' | 'transcribe' | 'rewrite' | 'sendText' | 'recordAgain' | 'cancel';
export interface VoiceSnapshot {
  state: VoiceState;
  pcmBytes: number;
  waveform: string;
  transcript: string;
  levels: number[];
  error?: string;
}
interface VoiceBridge {
  audioControl(isOpen: boolean): Promise<boolean>;
}
interface VoiceOptions {
  bridge: VoiceBridge;
  uploadAudio(pcm: Uint8Array): Promise<void>;
  transcribe(pcm: Uint8Array): Promise<string>;
  rewrite?(text: string): Promise<string>;
  sendText(text: string): Promise<void>;
  onChange(snapshot: VoiceSnapshot): void;
  maxDurationMs?: number;
}

const GLYPHS = '▁▂▃▄▅▆▇█';
const initialSnapshot = (): VoiceSnapshot => ({ state: 'idle', pcmBytes: 0, waveform: '', transcript: '', levels: [] });

export class VoiceSessionController {
  snapshot: VoiceSnapshot = initialSnapshot();
  private chunks: Uint8Array[] = [];
  private levels: number[] = [];
  private latestLevel = 0;
  private startedAt = 0;
  private timer?: ReturnType<typeof setInterval>;
  private stopping?: Promise<void>;
  private generation = 0;
  private disposed = false;
  private destination?: { accountID: string; chatID: string };
  private readonly maxDurationMs: number;

  constructor(private readonly options: VoiceOptions) {
    this.maxDurationMs = options.maxDurationMs ?? 120_000;
  }

  private change(state: VoiceState, error?: string): void {
    this.snapshot = { ...this.snapshot, state, pcmBytes: this.chunks.reduce((sum, chunk) => sum + chunk.length, 0), error };
    this.options.onChange({ ...this.snapshot });
  }

  private reset(): void {
    this.clearTimer();
    this.chunks = [];
    this.levels = [];
    this.latestLevel = 0;
    this.startedAt = 0;
    this.stopping = undefined;
    this.destination = undefined;
    this.snapshot = initialSnapshot();
    this.options.onChange({ ...this.snapshot });
  }

  private clearTimer(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  private tick = (): void => {
    if (this.snapshot.state !== 'recording') return;
    this.levels.push(Math.min(7, Math.round(this.latestLevel * 7)));
    this.latestLevel *= 0.6;
    if (this.levels.length > 64) this.levels = this.levels.slice(-64);
    const bars = this.levels.slice(-24);
    while (bars.length < 24) bars.unshift(0);
    const elapsed = Math.max(0, Math.floor((Date.now() - this.startedAt) / 1000));
    const minutes = String(Math.floor(elapsed / 60)).padStart(2, '0');
    const seconds = String(elapsed % 60).padStart(2, '0');
    this.snapshot = { ...this.snapshot, waveform: `${minutes}:${seconds} ${bars.map(level => GLYPHS[level]).join('')}`, levels: [...bars] };
    this.options.onChange({ ...this.snapshot });
    if (Date.now() - this.startedAt >= this.maxDurationMs) void this.stop();
  };

  async start(destination?: { accountID: string; chatID: string }): Promise<void> {
    if (this.disposed || this.snapshot.state === 'starting' || this.snapshot.state === 'recording') return;
    const generation = ++this.generation;
    this.reset();
    this.destination = destination;
    this.change('starting');
    const opened = await this.options.bridge.audioControl(true).catch(() => false);
    if (this.disposed || generation !== this.generation) {
      await this.options.bridge.audioControl(false).catch(() => false);
      return;
    }
    if (!opened) {
      await this.options.bridge.audioControl(false).catch(() => false);
      this.reset();
      this.change('error', 'Microphone unavailable');
      return;
    }
    this.startedAt = Date.now();
    this.change('recording');
    this.timer = setInterval(this.tick, 125);
  }

  getDestination(): { accountID: string; chatID: string } | undefined {
    return this.destination ? { ...this.destination } : undefined;
  }

  addPCM(pcm: Uint8Array): void {
    if (this.snapshot.state !== 'recording' || !pcm.length) return;
    this.chunks.push(new Uint8Array(pcm));
    this.latestLevel = Math.max(this.latestLevel, pcmLevel(pcm));
    this.snapshot = { ...this.snapshot, pcmBytes: this.snapshot.pcmBytes + pcm.length };
  }

  async stop(): Promise<void> {
    if (this.stopping) return this.stopping;
    if (this.snapshot.state !== 'recording') return;
    this.stopping = (async () => {
      const generation = this.generation;
      this.clearTimer();
      const stopped = await this.options.bridge.audioControl(false).catch(() => false);
      if (generation !== this.generation || this.disposed) {
        await this.options.bridge.audioControl(false).catch(() => false);
        return;
      }
      if (stopped) this.change('recorded');
      else this.change('error', 'Microphone stop failed; your recording is still available');
    })().finally(() => { this.stopping = undefined; });
    return this.stopping;
  }

  async choose(action: VoiceAction): Promise<void> {
    if (action === 'cancel') return this.cancel();
    if (action === 'recordAgain') return this.start(this.destination);
    if (!this.chunks.length || this.snapshot.state === 'sending' || this.snapshot.state === 'transcribing' || this.snapshot.state === 'rewriting') return;
    const generation = this.generation;
    try {
      if (action === 'audio') {
        this.change('sending');
        await this.options.uploadAudio(this.merge());
        if (generation !== this.generation || this.disposed) return;
        this.reset();
        return;
      }
      if (action === 'transcribe') {
        this.change('transcribing');
        const transcript = (await this.options.transcribe(this.merge())).trim();
        if (generation !== this.generation || this.disposed) return;
        this.snapshot = { ...this.snapshot, transcript };
        this.change('review');
        return;
      }
      if (action === 'rewrite' && this.options.rewrite) {
        this.change('rewriting');
        const rewritten = await this.options.rewrite(this.snapshot.transcript);
        if (generation !== this.generation || this.disposed) return;
        this.snapshot = { ...this.snapshot, transcript: rewritten };
        this.change('review');
        return;
      }
      if (action === 'sendText' && this.snapshot.state === 'review' && this.snapshot.transcript) {
        this.change('sending');
        await this.options.sendText(this.snapshot.transcript);
        if (generation !== this.generation || this.disposed) return;
        this.reset();
      }
    } catch (error) {
      if (generation === this.generation && !this.disposed) {
        if (action === 'rewrite') {
          // AIRewriteError carries a short reason that never includes the key or response body.
          const rawHint = error instanceof Error ? (error as Error & { hint?: unknown }).hint : undefined;
          const hint = typeof rawHint === 'string' ? rawHint : '';
          const message = error instanceof Error && error.message === 'AI rewrite is not configured'
            ? 'Configure AI Rewrite on the phone; original transcript kept'
            : hint ? `AI rewrite failed (${hint}); original transcript kept` : 'AI rewrite failed; original transcript kept';
          this.change('review', message);
          return;
        }
        this.change('error', 'Voice action failed; your recording is still available');
      }
    }
  }

  async cancel(): Promise<void> {
    this.generation += 1;
    this.clearTimer();
    await this.options.bridge.audioControl(false).catch(() => false);
    this.reset();
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    await this.cancel();
  }

  private merge(): Uint8Array {
    const merged = new Uint8Array(this.chunks.reduce((sum, chunk) => sum + chunk.length, 0));
    let offset = 0;
    for (const chunk of this.chunks) {
      merged.set(chunk, offset);
      offset += chunk.length;
    }
    return merged;
  }
}
