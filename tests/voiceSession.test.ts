import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VoiceSessionController } from '../src/services/audio/VoiceSessionController';

const pcm = () => new Uint8Array(3200).fill(128);
function setup(overrides: Record<string, unknown> = {}) {
  const bridge = (overrides.bridge as { audioControl: ReturnType<typeof vi.fn> } | undefined) ?? { audioControl: vi.fn().mockResolvedValue(true) };
  const callbacks = {
    uploadAudio: vi.fn().mockResolvedValue(undefined),
    transcribe: vi.fn().mockResolvedValue('Transcribed reply'),
    sendText: vi.fn().mockResolvedValue(undefined),
    onChange: vi.fn(),
  };
  const controller = new VoiceSessionController({ bridge, ...callbacks, maxDurationMs: 120_000, ...overrides });
  return { bridge, callbacks, controller };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });

describe('VoiceSessionController', () => {
  it('records PCM and waveform updates, then requires an explicit choice', async () => {
    const { bridge, callbacks, controller } = setup();
    await controller.start();
    controller.addPCM(pcm());
    await vi.advanceTimersByTimeAsync(500);
    expect(controller.snapshot.state).toBe('recording');
    expect(controller.snapshot.waveform).toContain('00:00');
    expect(callbacks.onChange).toHaveBeenCalled();
    await controller.stop();
    expect(controller.snapshot.state).toBe('recorded');
    expect(controller.snapshot.pcmBytes).toBe(3200);
    expect(callbacks.uploadAudio).not.toHaveBeenCalled();
    expect(bridge.audioControl).toHaveBeenLastCalledWith(false);
  });

  it('coalesces repeated start and stop taps', async () => {
    const { bridge, controller } = setup();
    await Promise.all([controller.start(), controller.start(), controller.start()]);
    expect(bridge.audioControl).toHaveBeenCalledTimes(1);
    await Promise.all([controller.stop(), controller.stop()]);
    expect(bridge.audioControl).toHaveBeenCalledTimes(2);
    expect(controller.snapshot.state).toBe('recorded');
  });

  it('handles microphone denial without leaving capture or buffers active', async () => {
    const { bridge, controller } = setup({ bridge: { audioControl: vi.fn().mockResolvedValue(false) } });
    await controller.start();
    expect(controller.snapshot.state).toBe('error');
    expect(controller.snapshot.pcmBytes).toBe(0);
    expect(bridge.audioControl).toHaveBeenCalledWith(false);
  });

  it('sends audio and clears it only after confirmed upload', async () => {
    const { callbacks, controller } = setup();
    await controller.start();
    controller.addPCM(pcm());
    await controller.stop();
    await controller.choose('audio');
    expect(callbacks.uploadAudio).toHaveBeenCalledOnce();
    expect(callbacks.uploadAudio.mock.calls[0][0]).toBeInstanceOf(Uint8Array);
    expect(controller.snapshot.state).toBe('idle');
    expect(controller.snapshot.pcmBytes).toBe(0);
  });

  it('retains audio after transcription failure and permits an audio fallback', async () => {
    const { callbacks, controller } = setup({ transcribe: vi.fn().mockRejectedValue(new Error('Provider unavailable')) });
    await controller.start();
    controller.addPCM(pcm());
    await controller.stop();
    await controller.choose('transcribe');
    expect(controller.snapshot.state).toBe('error');
    expect(controller.snapshot.pcmBytes).toBe(3200);
    await controller.choose('audio');
    expect(callbacks.uploadAudio).toHaveBeenCalledOnce();
  });

  it('reviews a transcript and sends text explicitly', async () => {
    const { callbacks, controller } = setup();
    await controller.start();
    controller.addPCM(pcm());
    await controller.stop();
    await controller.choose('transcribe');
    expect(controller.snapshot.state).toBe('review');
    expect(controller.snapshot.transcript).toBe('Transcribed reply');
    await controller.choose('sendText');
    expect(callbacks.sendText).toHaveBeenCalledWith('Transcribed reply');
    expect(controller.snapshot.state).toBe('idle');
  });

  it('cancels and disposes with hardware cleanup and empty buffers', async () => {
    const { bridge, controller } = setup();
    await controller.start();
    controller.addPCM(pcm());
    await controller.cancel();
    expect(controller.snapshot.state).toBe('idle');
    expect(controller.snapshot.pcmBytes).toBe(0);
    expect(bridge.audioControl).toHaveBeenCalledWith(false);
    await controller.start();
    controller.addPCM(pcm());
    await controller.dispose();
    expect(controller.snapshot.state).toBe('idle');
    expect(controller.snapshot.pcmBytes).toBe(0);
    expect(bridge.audioControl).toHaveBeenLastCalledWith(false);
  });

  it('stops at the duration cap with the recording preserved', async () => {
    const { bridge, controller } = setup({ maxDurationMs: 1_000 });
    await controller.start();
    controller.addPCM(pcm());
    await vi.advanceTimersByTimeAsync(1_100);
    expect(controller.snapshot.state).toBe('recorded');
    expect(controller.snapshot.pcmBytes).toBe(3200);
    expect(bridge.audioControl).toHaveBeenLastCalledWith(false);
  });

  it('invalidates a deferred microphone open after cancel', async () => {
    let open!: (value: boolean) => void;
    const bridge = { audioControl: vi.fn()
      .mockImplementationOnce(() => new Promise<boolean>(resolve => { open = resolve; }))
      .mockResolvedValue(true) };
    const { controller } = setup({ bridge });
    const starting = controller.start();
    await controller.cancel();
    open(true);
    await starting;
    expect(controller.snapshot.state).toBe('idle');
    expect(bridge.audioControl).toHaveBeenLastCalledWith(false);
  });

  it('ignores a deferred transcription after cancellation', async () => {
    let transcribed!: (value: string) => void;
    const { controller } = setup({ transcribe: vi.fn(() => new Promise<string>(resolve => { transcribed = resolve; })) });
    await controller.start({ accountID: 'account-a', chatID: 'chat-a' });
    controller.addPCM(pcm());
    await controller.stop();
    const transcription = controller.choose('transcribe');
    await controller.cancel();
    transcribed('Stale transcript');
    await transcription;
    expect(controller.snapshot.state).toBe('idle');
    expect(controller.snapshot.transcript).toBe('');
    expect(controller.getDestination()).toBeUndefined();
  });

  it('does not restart capture after disposal during microphone open', async () => {
    let open!: (value: boolean) => void;
    const bridge = { audioControl: vi.fn()
      .mockImplementationOnce(() => new Promise<boolean>(resolve => { open = resolve; }))
      .mockResolvedValue(true) };
    const { controller } = setup({ bridge });
    const starting = controller.start();
    await controller.dispose();
    open(true);
    await starting;
    expect(controller.snapshot.state).toBe('idle');
    await controller.start();
    expect(controller.snapshot.state).toBe('idle');
  });

  it('retains audio when stopping the microphone fails', async () => {
    const bridge = { audioControl: vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false) };
    const { controller } = setup({ bridge });
    await controller.start();
    controller.addPCM(pcm());
    await controller.stop();
    expect(controller.snapshot.state).toBe('error');
    expect(controller.snapshot.pcmBytes).toBe(3200);
  });
});
