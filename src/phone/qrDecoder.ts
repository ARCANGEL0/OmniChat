import jsQR from 'jsqr';

type Pending = { pixels: ImageData; resolve(text: string | undefined): void };

let worker: Worker | null | undefined;
let nextId = 0;
const pending = new Map<number, Pending>();

/** Finds a QR code in a picture drawn at most `maxSide` pixels across: small frames read fast and keep memory low. */
export async function readCodeAt(source: CanvasImageSource, width: number, height: number, maxSide: number): Promise<string | undefined> {
  if (!width || !height) return undefined;
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return undefined;
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return decode(context.getImageData(0, 0, canvas.width, canvas.height));
}

function decode(pixels: ImageData): Promise<string | undefined> {
  const reader = qrWorker();
  if (!reader) return Promise.resolve(decodeHere(pixels));
  return new Promise(resolve => {
    const id = ++nextId;
    pending.set(id, { pixels, resolve });
    reader.postMessage({ id, data: pixels.data, width: pixels.width, height: pixels.height });
  });
}

function decodeHere(pixels: ImageData): string | undefined {
  return jsQR(pixels.data, pixels.width, pixels.height, { inversionAttempts: 'attemptBoth' })?.data;
}

function qrWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = new Worker(new URL('./qrWorker.ts', import.meta.url), { type: 'module' });
  } catch {
    return (worker = null);
  }
  worker.onmessage = (event: MessageEvent<{ id: number; text?: string }>) => {
    pending.get(event.data.id)?.resolve(event.data.text);
    pending.delete(event.data.id);
  };
  // Some web views don't allow workers for local pages: read on the page instead, small frames only.
  worker.onerror = () => {
    worker?.terminate();
    worker = null;
    for (const { pixels, resolve } of pending.values()) resolve(decodeHere(pixels));
    pending.clear();
  };
  return worker;
}
