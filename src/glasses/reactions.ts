import { ImageContainerProperty } from '@evenrealities/even_hub_sdk';
import notoEmojiUrl from '@fontsource/noto-emoji/files/noto-emoji-emoji-400-normal.woff2?url';
import type { BeeperMessage } from '../services/beeperClient';
import type { ImagePart } from './chrome';

if (typeof FontFace !== 'undefined' && typeof document !== 'undefined' && document.fonts) {
  const font = new FontFace('Noto Emoji', `url(${notoEmojiUrl})`, { style: 'normal', weight: '400' });
  document.fonts.add(font);
  void font.load().catch(() => undefined);
}

export interface ReactionSummary {
  key: string;
  count: number;
}

export function reactionSummary(message: BeeperMessage): ReactionSummary[] {
  const groups = new Map<string, number>();
  for (const reaction of message.reactions ?? []) {
    const key = reaction.reactionKey || (typeof reaction.emoji === 'string' ? reaction.emoji : '');
    if (!key) continue;
    groups.set(key, (groups.get(key) ?? 0) + Math.max(1, reaction.users?.length ?? 0));
  }
  return [...groups].map(([key, count]) => ({ key, count })).slice(0, 3);
}

async function renderReactionBadges(summary: ReactionSummary[]): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  canvas.width = 120;
  canvas.height = 28;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 120, 28);
  const font = '18px "Noto Emoji", "Noto Sans JP", sans-serif';
  await document.fonts?.load(font, summary.map(item => item.key).join(''));
  ctx.font = font;
  ctx.textBaseline = 'top';
  summary.forEach((reaction, index) => {
    const x = index * 40;
    ctx.strokeStyle = '#777';
    ctx.strokeRect(x + 1, 1, 38, 26);
    ctx.fillStyle = '#fff';
    ctx.fillText(reaction.key, x + 4, 4);
    if (reaction.count > 1) {
      ctx.font = '11px "Manrope Variable", sans-serif';
      ctx.fillText(String(reaction.count), x + 25, 12);
      ctx.font = font;
    }
  });
  const pixels = ctx.getImageData(0, 0, 120, 28);
  for (let index = 0; index < pixels.data.length; index += 4) {
    const gray = (((pixels.data[index] * 77 + pixels.data[index + 1] * 150 + pixels.data[index + 2] * 29) >> 8) >> 4) * 17;
    pixels.data[index] = pixels.data[index + 1] = pixels.data[index + 2] = gray;
  }
  ctx.putImageData(pixels, 0, 0);
  const binary = atob(canvas.toDataURL('image/png').split(',')[1] ?? '');
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

export function reactionPart(message: BeeperMessage, id: number, x: number, y: number): ImagePart | null {
  const summary = reactionSummary(message);
  if (!summary.length) return null;
  const container = new ImageContainerProperty({ containerID: id, containerName: 'reactions', xPosition: x, yPosition: y, width: 120, height: 28, zOrderIndex: id });
  return {
    container,
    job: {
      containerID: id, containerName: 'reactions', cacheKey: JSON.stringify(summary),
      load: () => renderReactionBadges(summary),
    },
  };
}
