/** Trim leading/trailing silence while preserving 100 ms of natural padding. */
export function trimSilence(pcm: Uint8Array, threshold = 500): Uint8Array {
  const view = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  const chunkBytes = 640; // 20 ms at 16 kHz, signed 16-bit mono
  const peaks: number[] = [];
  for (let offset = 0; offset + 1 < pcm.byteLength; offset += chunkBytes) {
    let peak = 0;
    for (let index = offset; index + 1 < Math.min(offset + chunkBytes, pcm.byteLength); index += 2) {
      peak = Math.max(peak, Math.abs(view.getInt16(index, true)));
    }
    peaks.push(peak);
  }
  const first = peaks.findIndex(peak => peak >= threshold);
  let last = -1;
  for (let index = peaks.length - 1; index >= 0; index--) {
    if (peaks[index] >= threshold) { last = index; break; }
  }
  if (first < 0 || last < 0) return new Uint8Array();
  const padding = 3200; // 100 ms
  const start = Math.max(0, first * chunkBytes - padding);
  const end = Math.min(pcm.byteLength, (last + 1) * chunkBytes + padding);
  return pcm.subarray(start, end);
}
