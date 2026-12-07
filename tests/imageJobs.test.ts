import { describe, expect, it, vi } from 'vitest';
import { imageJobSignature, runImageJobs, type ImageJob } from '../src/glasses/imageJobs';

const job = (name: string, load = async () => new Uint8Array([1])): ImageJob => ({
  containerID: name === 'a' ? 20 : 21, containerName: name, cacheKey: name, load,
});

describe('serialized glasses image jobs', () => {
  it('waits for every image send before starting the next', async () => {
    const events: string[] = [];
    const bridge = { updateImageRawData: vi.fn(async ({ containerName }) => {
      events.push(`start-${containerName}`);
      await new Promise(resolve => setTimeout(resolve, 5));
      events.push(`end-${containerName}`);
      return 'success';
    }) };
    await runImageJobs(bridge, [job('a'), job('b')], () => true);
    expect(events).toEqual(['start-a', 'end-a', 'start-b', 'end-b']);
  });

  it('stops stale jobs before loading or sending the next image', async () => {
    const bridge = { updateImageRawData: vi.fn().mockResolvedValue('success') };
    let current = true;
    const first = vi.fn(async () => { current = false; return new Uint8Array([1]); });
    const second = vi.fn(async () => new Uint8Array([2]));
    await runImageJobs(bridge, [job('a', first), job('b', second)], () => current);
    expect(first).toHaveBeenCalledOnce();
    expect(second).not.toHaveBeenCalled();
    expect(bridge.updateImageRawData).not.toHaveBeenCalled();
  });

  it('normalizes typed image bytes to the number arrays the glasses take', async () => {
    const bridge = { updateImageRawData: vi.fn().mockResolvedValue('success') };
    await runImageJobs(bridge, [job('a', async () => new Uint8Array([1, 2, 255]))], () => true);
    const update = bridge.updateImageRawData.mock.calls[0][0];
    expect(Array.isArray(update.imageData)).toBe(true);
    expect(update.imageData).toEqual([1, 2, 255]);
  });

  it('times out a stalled image send instead of freezing the queue', async () => {
    vi.useFakeTimers();
    const bridge = { updateImageRawData: vi.fn(() => new Promise<string>(() => undefined)) };
    const pending = runImageJobs(bridge, [job('a')], () => true);
    await vi.advanceTimersByTimeAsync(0);
    const assertion = expect(pending).rejects.toThrow(/timed out/);
    await vi.advanceTimersByTimeAsync(9000);
    await assertion;
    vi.useRealTimers();
  });

  it('deduplicates signatures by container and cache key', () => {
    expect(imageJobSignature([job('a')])).toBe(imageJobSignature([job('a')]));
    expect(imageJobSignature([job('a')])).not.toBe(imageJobSignature([job('b')]));
  });
});
