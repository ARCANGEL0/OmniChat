import { ImageContainerProperty } from '@evenrealities/even_hub_sdk';
import { needsUnicodeRaster, renderUnicodeImage } from './unicodeText';
import { renderVoiceFooter } from './voiceFooter';
import type { ImageJob } from './imageJobs';

export interface ImagePart {
  container: ImageContainerProperty;
  job: ImageJob;
}

interface UnicodePartOptions {
  id: number;
  name: string;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize?: number;
  lineHeight?: number;
}

export function unicodeImagePart(options: UnicodePartOptions): ImagePart | null {
  if (!needsUnicodeRaster(options.text)) return null;
  const container = new ImageContainerProperty({
    containerID: options.id, containerName: options.name,
    xPosition: options.x, yPosition: options.y, width: options.width, height: options.height,
    zOrderIndex: options.id,
  });
  return {
    container,
    job: {
      containerID: options.id, containerName: options.name,
      cacheKey: `${options.text}:${options.width}x${options.height}:${options.fontSize ?? 20}`,
      load: () => renderUnicodeImage({
        text: options.text, width: options.width, height: options.height,
        fontSize: options.fontSize, lineHeight: options.lineHeight,
      }),
    },
  };
}

export function voiceFooterPart(levels: number[] = [], recording = false): ImagePart {
  const container = new ImageContainerProperty({
    containerID: 30, containerName: 'voice-ftr', xPosition: 446, yPosition: 250, width: 128, height: 34, zOrderIndex: 30,
  });
  return {
    container,
    job: {
      containerID: 30, containerName: 'voice-ftr', cacheKey: `${recording ? 1 : 0}:${levels.join(',')}`,
      load: () => renderVoiceFooter({ levels, recording }),
    },
  };
}

export const clockText = (date = new Date()): string =>
  `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
