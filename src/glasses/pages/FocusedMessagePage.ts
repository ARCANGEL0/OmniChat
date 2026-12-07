import { TextContainerProperty, ImageContainerProperty } from '@evenrealities/even_hub_sdk';
import { pxTruncate } from '@evenrealities/pretext';
import { formatMessageText, type BeeperChat, type BeeperMessage } from '../../services/beeperClient';
import { glassContent, utf8Length } from '../glassText';
import { needsUnicodeRaster, renderUnicodeImage } from '../unicodeText';
import { imgLayout, renderImageSlices } from '../imagePreview';
import { imageAttachmentFor, loadMessageImage } from '../messageMedia';
import { menuForFocusedMessage } from '../menus';
import { pageCount, type GlassesRenderPlan } from '../pageContract';
import type { ImageJob } from '../imageJobs';
import { unicodeImagePart, voiceFooterPart } from '../chrome';
import { reactionPart } from '../reactions';

interface FocusedOptions {
  part?: number;
  composer?: string;
  now?: string;
  recording?: boolean;
  voiceLevels?: number[];
  zoom?: number;
  beeperConfig?: { baseUrl: string; token: string } | null;
}

function textParts(text: string, unicode: boolean): string[] {
  const chars = [...text];
  if (!chars.length) return ['[media]'];
  if (unicode) {
    const parts: string[] = [];
    for (let index = 0; index < chars.length; index += 60) parts.push(chars.slice(index, index + 60).join(''));
    return parts;
  }
  const parts: string[] = [];
  let current = '';
  let bytes = 0;
  for (const char of chars) {
    const size = utf8Length(char);
    if (current && bytes + size > 900) {
      parts.push(current);
      current = '';
      bytes = 0;
    }
    current += char;
    bytes += size;
  }
  if (current) parts.push(current);
  return parts;
}

export function buildFocusedMessagePage(chat: BeeperChat, message: BeeperMessage, options: FocusedOptions = {}): GlassesRenderPlan {
  const attachment = imageAttachmentFor(message);
  const text = formatMessageText(message) || `[${message.type.toLowerCase()}]`;
  const unicode = !attachment && needsUnicodeRaster(text);
  const parts = textParts(text, unicode);
  const part = Math.max(0, Math.min(options.part ?? 0, parts.length - 1));
  const content = parts[part];
  const imageJobs: ImageJob[] = [];
  const images: ImageContainerProperty[] = [];

  if (attachment) {
    const layout = imgLayout(16 / 9, 8, 560);
    const zoom = Math.max(0.5, Math.min(3, options.zoom ?? 1));
    layout.boxes.forEach((box, index) => {
      const containerID = 20 + index;
      const containerName = `focus-img${index}`;
      images.push(new ImageContainerProperty({ containerID, containerName, xPosition: box.x, yPosition: box.y, width: box.w, height: box.h, zOrderIndex: containerID }));
      imageJobs.push({
        containerID, containerName, cacheKey: `${attachment.id}:${box.w}x${box.h}:zoom=${zoom}`,
        load: async () => {
          if (!options.beeperConfig) throw new Error('Beeper is not connected');
          const bitmap = await loadMessageImage(attachment, options.beeperConfig);
          try {
            const slices = await renderImageSlices(bitmap, layout, zoom);
            return slices[index];
          } finally { bitmap.close(); }
        },
      });
    });
  } else if (unicode) {
    const layout = imgLayout(288 / 192, 8, 560);
    layout.boxes.forEach((box, index) => {
      const containerID = 20 + index;
      const containerName = `focus-text${index}`;
      images.push(new ImageContainerProperty({ containerID, containerName, xPosition: box.x, yPosition: box.y, width: box.w, height: box.h, zOrderIndex: containerID }));
      imageJobs.push({
        containerID, containerName, cacheKey: `${message.id}:unicode:${part}:${content}:${layout.canvas.w}x${layout.canvas.h}`,
        load: async () => {
          const bytes = await renderUnicodeImage({ text: content, width: layout.canvas.w, height: layout.canvas.h, fontSize: 22, lineHeight: 28 });
          const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
          const bitmap = await createImageBitmap(new Blob([buffer], { type: 'image/png' }));
          try {
            const slices = await renderImageSlices(bitmap, layout);
            return slices[index];
          } finally { bitmap.close(); }
        },
      });
    });
  }

  const headerPart = unicodeImagePart({ id: 22, name: 'focus-title', text: chat.title || 'Conversation', x: 8, y: 4, width: 288, height: 34, fontSize: 20, lineHeight: 26 });
  const footerPart = voiceFooterPart(options.voiceLevels, options.recording);
  images.push(...(headerPart ? [headerPart.container] : []), footerPart.container);
  imageJobs.push(...(headerPart ? [headerPart.job] : []), footerPart.job);
  const reaction = reactionPart(message, 25, 16, 212);
  if (reaction) {
    images.push(reaction.container);
    imageJobs.push(reaction.job);
  }

  const page = {
    textObject: [
      new TextContainerProperty({ containerID: 1, containerName: 'topbar', xPosition: 1, yPosition: 2, width: 460, height: 38, paddingLength: 2, borderWidth: 0, borderColor: 0, borderRadius: 0, content: headerPart ? ' ' : glassContent(pxTruncate(chat.title || 'Conversation', 420)), isEventCapture: 0, zOrderIndex: 1 }),
      new TextContainerProperty({ containerID: 9, containerName: 'clock', xPosition: 465, yPosition: 2, width: 109, height: 38, paddingLength: 2, borderWidth: 0, borderColor: 0, borderRadius: 0, content: options.now ?? ' ', isEventCapture: 0, zOrderIndex: 9 }),
      new TextContainerProperty({ containerID: 2, containerName: 'focus-body', xPosition: 8, yPosition: 48, width: 560, height: 196, paddingLength: 6, borderWidth: 1, borderColor: 3, borderRadius: 6, content: attachment || unicode ? ' ' : glassContent(content), textColor: 2, isEventCapture: 0, zOrderIndex: 2 }),
      new TextContainerProperty({ containerID: 11, containerName: 'input', xPosition: 2, yPosition: 250, width: 572, height: 36, paddingLength: 2, borderWidth: 1, borderColor: 8, borderRadius: 0, content: glassContent(options.composer || 'Hold to close'), textColor: 3, isEventCapture: 1, zOrderIndex: 11 }),
    ],
    listObject: [],
    ...(images.length ? { imageObject: images } : {}),
    menuObject: menuForFocusedMessage(),
  };
  return { page: { ...page, containerTotalNum: pageCount(page), pageCount: parts.length }, imageJobs };
}
