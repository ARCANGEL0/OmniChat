import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk';
import jsQR from 'jsqr';

/**
 * Takes a photo with the phone camera through the Even app and reads the QR code in it.
 * Returns undefined when the user cancels or the photo holds no readable code.
 */
export async function scanPairingCode(): Promise<string | undefined> {
  const bridge = await waitForEvenAppBridge();
  const photo = await bridge.captureImageFromCamera();
  if (!photo?.base64) return undefined;
  const bytes = Uint8Array.from(atob(photo.base64), char => char.charCodeAt(0));
  return readQrCode(new Blob([bytes], { type: photo.mimeType || 'image/jpeg' }));
}

export async function readQrCode(image: Blob): Promise<string | undefined> {
  const bitmap = await createImageBitmap(image);
  // Phone photos are large; a code that fills part of a laptop screen still reads at this size, much faster.
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return undefined;
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  return jsQR(pixels.data, pixels.width, pixels.height, { inversionAttempts: 'attemptBoth' })?.data;
}
