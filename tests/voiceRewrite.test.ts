import { describe, expect, it, vi } from 'vitest';
import { VoiceSessionController } from '../src/services/audio/VoiceSessionController';
import { AIRewriteError } from '../src/services/ai';

async function recorded(rewrite: (text: string) => Promise<string>) {
  const states: string[] = [];
  const controller = new VoiceSessionController({
    bridge: { audioControl: vi.fn().mockResolvedValue(true) },
    uploadAudio: vi.fn().mockResolvedValue(undefined),
    transcribe: vi.fn().mockResolvedValue('original transcript'),
    sendText: vi.fn().mockResolvedValue(undefined),
    rewrite,
    onChange: snapshot => { if (snapshot.state === 'rewriting') states.push(snapshot.state); },
  });
  await controller.start({ accountID: 'a', chatID: 'chat' });
  controller.addPCM(new Uint8Array([1, 2, 3]));
  await controller.stop();
  await controller.choose('transcribe');
  return { controller, states };
}

describe('AI rewrite voice lifecycle', () => {
  it('shows loading and returns to review with corrected text', async () => {
    const { controller, states } = await recorded(async () => 'corrected transcript');
    await controller.choose('rewrite');
    expect(states).toContain('rewriting');
    expect(controller.snapshot.state).toBe('review');
    expect(controller.snapshot.transcript).toBe('corrected transcript');
  });

  it('keeps the original transcript after a rewrite failure', async () => {
    const { controller } = await recorded(async () => { throw new Error('AI failed'); });
    await controller.choose('rewrite');
    expect(controller.snapshot.state).toBe('review');
    expect(controller.snapshot.transcript).toBe('original transcript');
    expect(controller.snapshot.error).toMatch(/rewrite failed/i);
  });

  it('names the reason when the AI rewrite error carries a short hint', async () => {
    const { controller } = await recorded(async () => { throw new AIRewriteError('AI provider rate limited the request; try again shortly', 'rate limited', 429); });
    await controller.choose('rewrite');
    expect(controller.snapshot.transcript).toBe('original transcript');
    expect(controller.snapshot.error).toBe('AI rewrite failed (rate limited); original transcript kept');
  });

  it('guides unconfigured users to phone settings without losing the transcript', async () => {
    const { controller } = await recorded(async () => { throw new Error('AI rewrite is not configured'); });
    await controller.choose('rewrite');
    expect(controller.snapshot.state).toBe('review');
    expect(controller.snapshot.transcript).toBe('original transcript');
    expect(controller.snapshot.error).toMatch(/configure AI Rewrite on the phone/i);
  });

  it('ignores a late AI result after cancellation', async () => {
    let resolve!: (text: string) => void;
    const { controller } = await recorded(() => new Promise<string>(done => { resolve = done; }));
    const pending = controller.choose('rewrite');
    await controller.cancel();
    resolve('late corrected text');
    await pending;
    expect(controller.snapshot.state).toBe('idle');
    expect(controller.snapshot.transcript).toBe('');
  });
});
