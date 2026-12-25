import { ImageContainerProperty, TextContainerProperty } from '@evenrealities/even_hub_sdk';
import { getTextWidth } from '@evenrealities/pretext';
import { glassContent } from './glassText';
import { iconPart } from './mediaParts';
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

export const COMPOSER_IDLE = 'Tap to start recording';
const MIC_INDENT = ' '.repeat(Math.ceil(30 / (getTextWidth(' ') || 5)));

/**
 * The footer typebox: one closed frame with the mic drawn inside its left
 * edge. Only the text changes while listening, so updates stay in place.
 */
export function composerParts(recording = false): { mic: ImagePart; input(text?: string): TextContainerProperty } {
  return {
    mic: iconPart(recording ? 'micLive' : 'mic', 30, 'mic', 12, 256),
    input: (text?: string) => new TextContainerProperty({
      containerID: 11, containerName: 'input', xPosition: 2, yPosition: 250, width: 572, height: 37,
      paddingLength: 3, borderWidth: 1, borderColor: 6, borderRadius: 8,
      content: glassContent(`${MIC_INDENT}${text || COMPOSER_IDLE}`), textColor: 4,
      isEventCapture: 1, zOrderIndex: 11,
    }),
  };
}

export const clockText = (date = new Date()): string =>
  `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
