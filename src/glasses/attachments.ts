import { ImageContainerProperty } from '@evenrealities/even_hub_sdk';
import type { BeeperMessage } from '../services/beeperClient';
import type { ImagePart } from './chrome';

export function hasAttachment(message: BeeperMessage): boolean {
  return Boolean(message.attachments?.length || ['IMAGE', 'VIDEO', 'FILE', 'VOICE', 'AUDIO', 'STICKER'].includes(message.type));
}

async function renderAttachmentIcon(): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 24;
  const ctx = canvas.getContext('2d')!;
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(7, 13);
  ctx.bezierCurveTo(3, 8, 8, 2, 12, 6);
  ctx.lineTo(19, 13);
  ctx.bezierCurveTo(23, 18, 17, 23, 13, 19);
  ctx.lineTo(5, 11);
  ctx.bezierCurveTo(2, 8, 2, 4, 5, 2);
  ctx.bezierCurveTo(8, 0, 11, 1, 13, 3);
  ctx.lineTo(20, 10);
  ctx.stroke();
  const binary = atob(canvas.toDataURL('image/png').split(',')[1] ?? '');
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

export function attachmentPart(message: BeeperMessage, id: number, x: number, y: number): ImagePart | null {
  if (!hasAttachment(message)) return null;
  const container = new ImageContainerProperty({ containerID: id, containerName: 'attachment', xPosition: x, yPosition: y, width: 24, height: 24, zOrderIndex: id });
  return { container, job: { containerID: id, containerName: 'attachment', cacheKey: 'paperclip', load: renderAttachmentIcon } };
}
