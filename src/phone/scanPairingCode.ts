import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk';
import { readCodeAt } from './qrDecoder';

interface Photo {
  base64: string;
  mimeType?: string;
}

interface PhotoScan {
  capture(): Promise<Photo | null>;
  readAt(image: ImageBitmap, maxSide: number): Promise<string | undefined>;
  open?(blob: Blob): Promise<ImageBitmap>;
}

// Phone photos are around 12 megapixels. Reading one at full size froze the page for tens of seconds
// and got the app killed; a screen with a QR code reads fine at these sizes.
const PHOTO_SIZES = [640, 960];

/** The fallback when the live camera isn't available: one photo through the Even app. */
export function scanPairingCodeFromPhoto(): Promise<string | undefined> {
  return scanPhoto({
    capture: async () => (await waitForEvenAppBridge()).captureImageFromCamera(),
    readAt: (image, maxSide) => readCodeAt(image, image.width, image.height, maxSide),
  });
}

export async function scanPhoto({ capture, readAt, open = blob => createImageBitmap(blob) }: PhotoScan): Promise<string | undefined> {
  const photo = await capture();
  if (!photo?.base64) return undefined;
  const image = await open(base64ToBlob(photo.base64, photo.mimeType || 'image/jpeg'));
  try {
    for (const maxSide of PHOTO_SIZES) {
      const code = await readAt(image, maxSide);
      if (code) return code;
    }
    return undefined;
  } finally {
    image.close();
  }
}

export function base64ToBlob(base64: string, mimeType: string): Blob {
  // A plain loop into a sized array: Uint8Array.from with a mapping function took over 8 s on a phone photo.
  const binary = atob(base64.replace(/^data:[^,]*,/, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mimeType });
}
