import { ImageContainerProperty } from '@evenrealities/even_hub_sdk';
import type { BeeperChat } from '../services/beeperClient';
import { avatarUrlForChat, loadAssetBitmap } from './messageMedia';
import type { ImagePart } from './chrome';

const visualLabel = (chat: BeeperChat): string => `${chat.title || 'Chat'}${chat.unreadCount ? ` [${chat.unreadCount}]` : ''}`;

const visualCache = new Map<string, Promise<Uint8Array>>();

interface VisualSliceOptions {
  id: number;
  name: string;
  chats: BeeperChat[];
  x: number;
  y: number;
  width: number;
  height: number;
  config?: { baseUrl: string; token: string } | null;
}

function ellipsize(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const chars = [...text];
  while (chars.length && ctx.measureText(`${chars.join('')}…`).width > maxWidth) chars.pop();
  return `${chars.join('')}…`;
}

async function renderSlice(options: VisualSliceOptions): Promise<Uint8Array> {
  const { width, height, chats, config } = options;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);
  const font = '20px "Noto Sans JP", "Manrope Variable", "Noto Sans", sans-serif';
  await document.fonts?.load(font, chats.map(visualLabel).join('\n'));
  ctx.font = font;
  ctx.textBaseline = 'top';

  for (let index = 0; index < chats.length; index++) {
    const chat = chats[index];
    const y = index * 30;
    let bitmap: ImageBitmap | undefined;
    const raw = avatarUrlForChat(chat);
    if (config && raw) {
      try { bitmap = await loadAssetBitmap(raw, config); } catch { bitmap = undefined; }
    }
    ctx.save();
    ctx.beginPath();
    ctx.arc(38, y + 15, 14, 0, Math.PI * 2);
    ctx.clip();
    if (bitmap) ctx.drawImage(bitmap, 24, y + 1, 28, 28);
    ctx.restore();
    bitmap?.close();
    if (!bitmap) {
      const initial = [...(chat.title || '?').trim()][0]?.toUpperCase() || '?';
      ctx.fillStyle = '#bbb';
      ctx.textAlign = 'center';
      ctx.fillText(initial, 38, y + 5);
      ctx.textAlign = 'left';
    }
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'left';
    ctx.fillText(ellipsize(ctx, visualLabel(chat), width - 68), 64, y + 4);
  }

  const pixels = ctx.getImageData(0, 0, width, height);
  for (let index = 0; index < pixels.data.length; index += 4) {
    const gray = (((pixels.data[index] * 77 + pixels.data[index + 1] * 150 + pixels.data[index + 2] * 29) >> 8) >> 4) * 17;
    pixels.data[index] = pixels.data[index + 1] = pixels.data[index + 2] = gray;
  }
  ctx.putImageData(pixels, 0, 0);
  const binary = atob(canvas.toDataURL('image/png').split(',')[1] ?? '');
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

export function chatVisualPart(options: VisualSliceOptions): ImagePart {
  const container = new ImageContainerProperty({
    containerID: options.id, containerName: options.name,
    xPosition: options.x, yPosition: options.y, width: options.width, height: options.height,
    zOrderIndex: options.id,
  });
  const cacheKey = `${options.chats.map(chat => `${chat.id}:${chat.imgURL ?? ''}:${visualLabel(chat)}`).join('|')}:${options.width}x${options.height}`;
  return {
    container,
    job: {
      containerID: options.id, containerName: options.name, cacheKey,
      load: () => {
        const cached = visualCache.get(cacheKey);
        if (cached) return cached;
        const rendered = renderSlice(options);
        visualCache.set(cacheKey, rendered);
        void rendered.catch(() => visualCache.delete(cacheKey));
        return rendered;
      },
    },
  };
}
