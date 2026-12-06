export interface VoiceFooterFrame {
  levels: number[];
  recording: boolean;
}

/** Small 4-bit footer: live level bars on the left, microphone at the right. */
export async function renderVoiceFooter({ levels, recording }: VoiceFooterFrame): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 34;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 128, 34);
  const bars = levels.slice(-22);
  bars.forEach((level, index) => {
    const height = Math.max(2, Math.round(Math.max(0, Math.min(7, level)) * 3.5));
    const shade = Math.round(70 + level * 24);
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ctx.fillRect(index * 4, 28 - height, 3, height);
  });
  // Microphone capsule, stem and base; bright while listening.
  ctx.strokeStyle = recording ? '#fff' : '#777';
  ctx.fillStyle = recording ? '#fff' : '#777';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(103, 4, 12, 18, 6);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(109, 18, 9, 0, Math.PI);
  ctx.stroke();
  ctx.fillRect(108, 26, 2, 5);
  ctx.fillRect(103, 30, 12, 2);
  const pixels = ctx.getImageData(0, 0, 128, 34);
  for (let index = 0; index < pixels.data.length; index += 4) {
    const gray = (((pixels.data[index] * 77 + pixels.data[index + 1] * 150 + pixels.data[index + 2] * 29) >> 8) >> 4) * 17;
    pixels.data[index] = pixels.data[index + 1] = pixels.data[index + 2] = gray;
  }
  ctx.putImageData(pixels, 0, 0);
  const binary = atob(canvas.toDataURL('image/png').split(',')[1] ?? '');
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}
