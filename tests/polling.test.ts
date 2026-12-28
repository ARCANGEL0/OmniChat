import { afterEach, describe, expect, it, vi } from 'vitest';
import { startBeeperPolling } from '../src/services/polling';

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('Beeper polling lifecycle', () => {
  it('does not overlap slow loads and stops cleanly', async () => {
    vi.useFakeTimers();
    let resolve!: () => void;
    const load = vi.fn(() => new Promise<void>(done => { resolve = done; }));
    const { stop } = startBeeperPolling(load, 3000);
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

  it('folds refreshes in quick succession into one load', async () => {
    vi.useFakeTimers();
    const load = vi.fn().mockResolvedValue(undefined);
    const polling = startBeeperPolling(load, 60_000, 1000);
    polling.refresh();
    polling.refresh();
    polling.refresh();
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(1);
    polling.refresh();
    await vi.advanceTimersByTimeAsync(500);
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(500);
    expect(load).toHaveBeenCalledTimes(2);
    polling.stop();
  });

  it('loads once more when a refresh comes in during a load', async () => {
    vi.useFakeTimers();
    let resolve!: () => void;
    const load = vi.fn(() => new Promise<void>(done => { resolve = done; }));
    const polling = startBeeperPolling(load, 60_000, 0);
    polling.refresh();
    await vi.advanceTimersByTimeAsync(0);
    polling.refresh();
    await vi.advanceTimersByTimeAsync(100);
    expect(load).toHaveBeenCalledTimes(1);
    resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(2);
    resolve();
    polling.stop();
  });

  it('refreshes while hidden, and when the page shows again', async () => {
    vi.useFakeTimers();
    const load = vi.fn().mockResolvedValue(undefined);
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    const polling = startBeeperPolling(load, 60_000, 0);
    polling.refresh();
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(1);
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(2);
    polling.stop();
  });

  it('pauses while the document is hidden', async () => {
    vi.useFakeTimers();
    const load = vi.fn().mockResolvedValue(undefined);
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    const { stop } = startBeeperPolling(load, 3000);
    await vi.advanceTimersByTimeAsync(9000);
    expect(load).not.toHaveBeenCalled();
    hidden.mockReturnValue(false);
    await vi.advanceTimersByTimeAsync(3000);
    expect(load).toHaveBeenCalledTimes(1);
    stop();
  });
});
