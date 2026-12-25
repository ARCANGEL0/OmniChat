import { nativeGlyph } from './glassText';
import notoJapaneseUrl from '@fontsource/noto-sans-jp/files/noto-sans-jp-japanese-400-normal.woff2?url';

if (typeof FontFace !== 'undefined' && typeof document !== 'undefined' && document.fonts) {
  const font = new FontFace('Noto Sans JP', `url(${notoJapaneseUrl})`, { style: 'normal', weight: '400' });
  document.fonts.add(font);
  void font.load().catch(() => undefined);
}

export interface UnicodeImageRequest {
  text: string;
  width: number;
  height: number;
  fontSize?: number;
  lineHeight?: number;
  padding?: number;
}

export type UnicodeRenderer = (request: UnicodeImageRequest) => Promise<Uint8Array>;
const cache = new Map<string, Promise<Uint8Array>>();
/** True when the firmware's native font cannot show the original text. */
export function needsUnicodeRaster(text: string): boolean {
  for (const char of text.normalize('NFC')) {
    const code = char.codePointAt(0) ?? 0;
    if (code === 0x0a || code === 0x20) continue;
    if (!nativeGlyph(code)) return true;
  }
  return false;
}

/** Render and cache a PNG bitmap; callers can inject a renderer for tests. */
export function renderUnicodeImage(request: UnicodeImageRequest, renderer: UnicodeRenderer = renderCanvas): Promise<Uint8Array> {
  const key = JSON.stringify(request);
  const cached = cache.get(key);
  if (cached) return cached;
  const rendered = renderer(request);
  cache.set(key, rendered);
  void rendered.catch(() => cache.delete(key));
  return rendered;
}

function linesFor(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const char of text) {
    if (char === '\n' || (line && ctx.measureText(line + char).width > maxWidth)) {
      lines.push(line);
      line = char === '\n' ? '' : char;
      if (lines.length === maxLines) break;
    } else line += char;
  }
  if (lines.length < maxLines && line) lines.push(line);
  return lines;
}

async function renderCanvas(request: UnicodeImageRequest): Promise<Uint8Array> {
  const fontSize = request.fontSize ?? 24;
  const lineHeight = request.lineHeight ?? Math.round(fontSize * 1.3);
  const padding = request.padding ?? 4;
  const font = `${fontSize}px "Noto Sans JP", "Manrope Variable", "Noto Sans", sans-serif`;
  await document.fonts?.load(font, request.text);
  const canvas = document.createElement('canvas');
  canvas.width = request.width;
  canvas.height = request.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.font = font;
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#fff';
  const maxLines = Math.max(1, Math.floor((canvas.height - padding * 2) / lineHeight));
  const lines = linesFor(ctx, request.text, canvas.width - padding * 2, maxLines);
  lines.forEach((line, index) => ctx.fillText(line, padding, padding + index * lineHeight));
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  for (let index = 0; index < pixels.data.length; index += 4) {
    const gray = (((pixels.data[index] * 77 + pixels.data[index + 1] * 150 + pixels.data[index + 2] * 29) >> 8) >> 4) * 17;
    pixels.data[index] = pixels.data[index + 1] = pixels.data[index + 2] = gray;
  }
  ctx.putImageData(pixels, 0, 0);
  const binary = atob(canvas.toDataURL('image/png').split(',')[1] ?? '');
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}
