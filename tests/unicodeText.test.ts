import { describe, expect, it, vi } from 'vitest';
import { needsUnicodeRaster, renderUnicodeImage } from '../src/glasses/unicodeText';

describe('Unicode raster detection and caching', () => {
  it('uses native text for supported Latin and raster for Japanese and emoji', () => {
    expect(needsUnicodeRaster('Hello Olá')).toBe(false);
    expect(needsUnicodeRaster('Ą ą')).toBe(true);
    expect(needsUnicodeRaster('日本語のグループ')).toBe(true);
    expect(needsUnicodeRaster('Rocket 🚀')).toBe(true);
    expect(needsUnicodeRaster('ᴀʀᴄ small caps')).toBe(true);
  });

  it('reuses an identical rendered bitmap instead of rerasterizing', async () => {
    const renderer = vi.fn().mockResolvedValue(new Uint8Array([1, 2, 3]));
    const request = { text: '日本語', width: 288, height: 40, fontSize: 24 };
    const first = await renderUnicodeImage(request, renderer);
    const second = await renderUnicodeImage(request, renderer);
    expect(second).toBe(first);
    expect(renderer).toHaveBeenCalledOnce();
    expect(renderer).toHaveBeenCalledWith(request);
  });
});
