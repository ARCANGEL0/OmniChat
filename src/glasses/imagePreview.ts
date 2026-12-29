// A focused photo sits inside the normal full-page message bubble, same as the video preview.
// One image container is at most 288x144, so a big photo is cut across up to two of them:
// wide photos (aspect >= 2) go side by side across the bubble, tall ones (aspect <= 1.44) are
// stacked to the full bubble height, and anything in between gets a single centred 288x144.
// The bitmap is contain-fit, never stretched.

export type ImgMode = 'wide' | 'tall' | 'single';

interface Size { w: number; h: number }
interface Box extends Size { x: number; y: number }

// The photo is drawn once at canvas size, then cut into the boxes.
export interface ImgLayout { mode: ImgMode; boxes: Box[]; canvas: Size }

const CONTAINER_MAX = { w: 288, h: 144 };
const PHOTO_TOP = 44;
const PHOTO_HEIGHT = 200;
// Leaves the bubble border showing around the photo.
const BORDER_GAP = 4;

function centredIn(area: Box, w: number, h: number): Box {
  return { x: area.x + Math.round((area.w - w) / 2), y: area.y + Math.round((area.h - h) / 2), w, h };
}

function splitSideBySide({ x, y, w, h }: Box): Box[] {
  const left = Math.floor(w / 2);
  return [{ x, y, w: left, h }, { x: x + left, y, w: w - left, h }];
}

function splitStacked({ x, y, w, h }: Box): Box[] {
  const top = Math.floor(h / 2);
  return [{ x, y, w, h: top }, { x, y: y + top, w, h: h - top }];
}

const SPLIT: Record<ImgMode, (frame: Box) => Box[]> = {
  wide: splitSideBySide,
  tall: splitStacked,
  single: frame => [frame],
};

function modeFor(aspect: number): ImgMode {
  if (aspect >= 2) return 'wide';
  if (aspect <= 1.44) return 'tall';
  return 'single';
}

/** bubbleWidth is the bubble's inner width. */
export function imgLayout(aspect: number, bubbleX: number, bubbleWidth: number): ImgLayout {
  const area: Box = { x: bubbleX + BORDER_GAP, y: PHOTO_TOP + BORDER_GAP, w: bubbleWidth - 2 * BORDER_GAP, h: PHOTO_HEIGHT - 2 * BORDER_GAP };
  const mode = modeFor(aspect);
  // Wide photos take the whole bubble width, tall ones its whole height.
  const w = mode === 'wide' ? area.w : Math.min(CONTAINER_MAX.w, area.w);
  const h = mode === 'tall' ? area.h : Math.min(CONTAINER_MAX.h, area.h);
  const frame = centredIn(area, w, h);
  return { mode, canvas: { w, h }, boxes: SPLIT[mode](frame) };
}

function blankCanvas(w: number, h: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

function drawPhoto(bitmap: ImageBitmap, { w: boxW, h: boxH }: Size, zoom: number): HTMLCanvasElement {
  const canvas = blankCanvas(boxW, boxH);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const scale = zoom * Math.min(boxW / bitmap.width, boxH / bitmap.height);
  const drawnW = Math.max(1, Math.round(bitmap.width * scale));
  const drawnH = Math.max(1, Math.round(bitmap.height * scale));
  ctx.drawImage(bitmap, (boxW - drawnW) / 2, (boxH - drawnH) / 2, drawnW, drawnH);
  return canvas;
}

// The G2 shows 16 grey levels, and fewer distinct values also make a smaller PNG.
function reduceToGreyLevels(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!;
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = image.data;
  for (let at = 0; at < px.length; at += 4) {
    const luma = (px[at] * 77 + px[at + 1] * 150 + px[at + 2] * 29) >> 8;
    const level = luma >> 4;
    px[at] = px[at + 1] = px[at + 2] = level * 17;
  }
  ctx.putImageData(image, 0, 0);
}

function cropToPng(source: HTMLCanvasElement, x: number, y: number, w: number, h: number): number[] {
  const piece = blankCanvas(w, h);
  piece.getContext('2d')!.drawImage(source, x, y, w, h, 0, 0, w, h);
  const base64 = piece.toDataURL('image/png').split(',')[1] ?? '';
  return Array.from(atob(base64), char => char.charCodeAt(0));
}

/** One PNG per box of imgLayout(), in the same order. */
export async function renderImageSlices(bitmap: ImageBitmap, layout: ImgLayout, zoom = 1): Promise<number[][]> {
  const photo = drawPhoto(bitmap, layout.canvas, zoom);
  reduceToGreyLevels(photo);
  const origin = layout.boxes[0];
  return layout.boxes.map(box => cropToPng(photo, box.x - origin.x, box.y - origin.y, box.w, box.h));
}
