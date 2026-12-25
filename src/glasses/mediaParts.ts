import { ImageContainerProperty } from '@evenrealities/even_hub_sdk';
import type { MediaInfo } from '../domain/media';
import type { ImagePart } from './chrome';
import { loadAssetBitmap } from './messageMedia';

export type IconKind = 'mic' | 'micLive' | 'speaker' | 'file' | 'viewOnce';
export type BeeperConfig = { baseUrl: string; token: string } | null | undefined;

const bytesCache = new Map<string, Promise<Uint8Array>>();

/** Cache rendered bytes; a failed render is forgotten so a later page retries it. */
function cached(key: string, render: () => Promise<Uint8Array>): Promise<Uint8Array> {
  const hit = bytesCache.get(key);
  if (hit) return hit;
  const pending = render();
  bytesCache.set(key, pending);
  void pending.catch(() => bytesCache.delete(key));
  return pending;
}

function canvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const element = document.createElement('canvas');
  element.width = width;
  element.height = height;
  const ctx = element.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);
  return [element, ctx];
}

/** Quantize to the panel's 16 grey levels and encode as PNG bytes. */
function toPng(element: HTMLCanvasElement, ctx: CanvasRenderingContext2D): Uint8Array {
  const pixels = ctx.getImageData(0, 0, element.width, element.height);
  for (let index = 0; index < pixels.data.length; index += 4) {
    const gray = (((pixels.data[index] * 77 + pixels.data[index + 1] * 150 + pixels.data[index + 2] * 29) >> 8) >> 4) * 17;
    pixels.data[index] = pixels.data[index + 1] = pixels.data[index + 2] = gray;
  }
  ctx.putImageData(pixels, 0, 0);
  const binary = atob(element.toDataURL('image/png').split(',')[1] ?? '');
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

function drawIcon(ctx: CanvasRenderingContext2D, kind: IconKind): void {
  const bright = kind !== 'mic';
  ctx.strokeStyle = ctx.fillStyle = bright ? '#fff' : '#8a8a8a';
  ctx.lineWidth = 2;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  if (kind === 'mic' || kind === 'micLive') {
    ctx.roundRect(8, 2, 8, 13, 4);
    if (kind === 'micLive') ctx.fill(); else ctx.stroke();
    ctx.beginPath();
    ctx.arc(12, 11, 7, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.moveTo(12, 18); ctx.lineTo(12, 22);
    ctx.moveTo(8, 22); ctx.lineTo(16, 22);
    ctx.stroke();
  } else if (kind === 'speaker') {
    ctx.moveTo(3, 9); ctx.lineTo(7, 9); ctx.lineTo(12, 4); ctx.lineTo(12, 20); ctx.lineTo(7, 15); ctx.lineTo(3, 15); ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(13, 12, 5, -0.3 * Math.PI, 0.3 * Math.PI);
    ctx.moveTo(18.5, 5.5); ctx.arc(13, 12, 9, -0.3 * Math.PI, 0.3 * Math.PI);
    ctx.stroke();
  } else if (kind === 'file') {
    ctx.moveTo(5, 2); ctx.lineTo(14, 2); ctx.lineTo(19, 7); ctx.lineTo(19, 22); ctx.lineTo(5, 22); ctx.closePath();
    ctx.moveTo(14, 2); ctx.lineTo(14, 7); ctx.lineTo(19, 7);
    ctx.moveTo(8, 12); ctx.lineTo(16, 12); ctx.moveTo(8, 16); ctx.lineTo(16, 16);
    ctx.stroke();
  } else {
    ctx.moveTo(2, 12); ctx.quadraticCurveTo(12, 1, 22, 12); ctx.quadraticCurveTo(12, 23, 2, 12);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(12, 12, 3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(4, 21); ctx.lineTo(20, 3); ctx.stroke();
  }
}

export function iconFor(media: MediaInfo): IconKind | undefined {
  if (media.kind === 'voice') return 'micLive';
  if (media.kind === 'audio') return 'speaker';
  if (media.kind === 'file') return 'file';
  if (media.kind === 'viewOnce') return 'viewOnce';
  return undefined;
}

export function iconPart(kind: IconKind, id: number, name: string, x: number, y: number): ImagePart {
  return {
    container: new ImageContainerProperty({ containerID: id, containerName: name, xPosition: x, yPosition: y, width: 24, height: 24, zOrderIndex: id }),
    job: {
      containerID: id, containerName: name, cacheKey: `icon:${kind}`,
      load: () => cached(`icon:${kind}`, async () => {
        const [element, ctx] = canvas(24, 24);
        drawIcon(ctx, kind);
        return toPng(element, ctx);
      }),
    },
  };
}

function drawBadge(ctx: CanvasRenderingContext2D, text: string, x: number, y: number): void {
  ctx.font = 'bold 13px "Manrope Variable", sans-serif';
  const width = Math.ceil(ctx.measureText(text).width) + 8;
  ctx.fillStyle = '#000';
  ctx.fillRect(x, y, width, 18);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, width - 1, 17);
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + 4, y + 9.5);
}

async function renderThumb(media: MediaInfo, width: number, height: number, config: BeeperConfig): Promise<Uint8Array> {
  const [element, ctx] = canvas(width, height);
  const raw = media.kind === 'video' ? media.attachment?.posterImg : media.attachment?.srcURL || media.attachment?.url || media.attachment?.thumbnailUrl;
  try {
    if (!config || !raw) throw new Error('No downloadable preview');
    const bitmap = await loadAssetBitmap(raw, config);
    try {
      // Stickers keep their whole shape; photos and posters fill the box.
      const scale = media.kind === 'sticker'
        ? Math.min(width / bitmap.width, height / bitmap.height)
        : Math.max(width / bitmap.width, height / bitmap.height);
      const w = bitmap.width * scale, h = bitmap.height * scale;
      ctx.drawImage(bitmap, (width - w) / 2, (height - h) / 2, w, h);
    } finally { bitmap.close(); }
  } catch {
    ctx.strokeStyle = '#777';
    ctx.strokeRect(0.5, 0.5, width - 1, height - 1);
    ctx.fillStyle = '#bbb';
    ctx.font = '14px "Manrope Variable", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`Couldn't load ${media.kind === 'video' ? 'video' : 'image'}`, width / 2, height / 2);
    // Do not cache the placeholder: the next page render retries the download.
    throw Object.assign(new Error('preview failed'), { bytes: toPng(element, ctx) });
  }
  if (media.kind === 'gif') drawBadge(ctx, 'GIF', 4, height - 22);
  if (media.kind === 'video') {
    ctx.fillStyle = 'rgba(0,0,0,.6)';
    ctx.beginPath(); ctx.arc(width / 2, height / 2, 16, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.moveTo(width / 2 - 5, height / 2 - 8); ctx.lineTo(width / 2 + 9, height / 2); ctx.lineTo(width / 2 - 5, height / 2 + 8); ctx.closePath(); ctx.fill();
    if (media.durationLabel) {
      ctx.font = 'bold 13px "Manrope Variable", sans-serif';
      drawBadge(ctx, media.durationLabel, width - Math.ceil(ctx.measureText(media.durationLabel).width) - 12, height - 22);
    }
  }
  return toPng(element, ctx);
}

export function thumbPart(media: MediaInfo, id: number, name: string, x: number, y: number, width: number, height: number, config: BeeperConfig): ImagePart {
  const key = `thumb:${media.attachment?.id ?? name}:${media.kind}:${width}x${height}`;
  return {
    container: new ImageContainerProperty({ containerID: id, containerName: name, xPosition: x, yPosition: y, width, height, zOrderIndex: id }),
    job: {
      containerID: id, containerName: name, cacheKey: key,
      load: () => cached(key, () => renderThumb(media, width, height, config))
        .catch((error: { bytes?: Uint8Array }) => { if (error?.bytes) return error.bytes; throw error; }),
    },
  };
}
