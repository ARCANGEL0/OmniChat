import { afterEach, describe, expect, it, vi } from 'vitest';
import { startBeeperPolling } from '../src/services/polling';

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('Beeper polling lifecycle', () => {
  it('does not overlap slow loads and stops cleanly', async () => {
    vi.useFakeTimers();
    let resolve!: () => void;
    const load = vi.fn(() => new Promise<void>(done => { resolve = done; }));
    const stop = startBeeperPolling(load, 3000);
    await vi.advanceTimersByTimeAsync(3000);
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(6000);
    expect(load).toHaveBeenCalledTimes(1);
    resolve();
    await vi.advanceTimersByTimeAsync(3000);
    expect(load).toHaveBeenCalledTimes(2);
    stop();
    await vi.advanceTimersByTimeAsync(10000);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('pauses while the document is hidden', async () => {
    vi.useFakeTimers();
    const load = vi.fn().mockResolvedValue(undefined);
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    const stop = startBeeperPolling(load, 3000);
    await vi.advanceTimersByTimeAsync(9000);
    expect(load).not.toHaveBeenCalled();
    hidden.mockReturnValue(false);
    await vi.advanceTimersByTimeAsync(3000);
    expect(load).toHaveBeenCalledTimes(1);
    stop();
  });
});
