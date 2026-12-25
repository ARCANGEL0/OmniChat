import { ImageContainerProperty } from '@evenrealities/even_hub_sdk';
import { siDiscord, siSignal, siTelegram, siWhatsapp } from 'simple-icons';
import type { BeeperAccount } from '../services/beeperClient';
import type { ImagePart } from './chrome';
import omniIconUrl from '../assets/omnichat-icon.png';

export function networkDisplayName(account: BeeperAccount): string {
  const raw = (account.network || account.bridge?.type || 'Account').toLowerCase();
  if (raw.includes('whatsapp')) return 'WhatsApp';
  if (raw.includes('discord')) return 'Discord';
  if (raw.includes('telegram')) return 'Telegram';
  if (raw.includes('signal')) return 'Signal';
  if (raw.includes('beeper')) return 'Beeper';
  if (raw.includes('imessage')) return 'iMessage';
  if (raw.includes('slack')) return 'Slack';
  return raw.replace(/^(local|cloud)[-_]/, '').replace(/^./, char => char.toUpperCase());
}

export function officialIconPath(network: string): string | undefined {
  return ({ Telegram: siTelegram.path, Discord: siDiscord.path, WhatsApp: siWhatsapp.path, Signal: siSignal.path } as Record<string, string>)[network];
}

function pngBytes(canvas: HTMLCanvasElement): Uint8Array {
  const ctx = canvas.getContext('2d')!;
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  for (let index = 0; index < pixels.data.length; index += 4) {
    const gray = (((pixels.data[index] * 77 + pixels.data[index + 1] * 150 + pixels.data[index + 2] * 29) >> 8) >> 4) * 17;
    pixels.data[index] = pixels.data[index + 1] = pixels.data[index + 2] = gray;
  }
  ctx.putImageData(pixels, 0, 0);
  const binary = atob(canvas.toDataURL('image/png').split(',')[1] ?? '');
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

async function renderNetworkIcon(account: BeeperAccount, size: number): Promise<Uint8Array> {
  const name = networkDisplayName(account);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size, size);
  if (name === 'Beeper') return renderAppIcon(size);
  const officialPath = officialIconPath(name);
  if (officialPath) {
    ctx.save();
    ctx.scale(size / 24, size / 24);
    ctx.fillStyle = '#fff';
    ctx.fill(new Path2D(officialPath));
    ctx.restore();
  } else {
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${Math.round(size * 0.6)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name.charAt(0), size / 2, size / 2);
  }
  return pngBytes(canvas);
}

async function renderAppIcon(size = 24): Promise<Uint8Array> {
  const response = await fetch(omniIconUrl);
  if (!response.ok) throw new Error('App icon failed to load');
  const bitmap = await createImageBitmap(await response.blob());
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  // The mark is pixel art: scale it in whole pixels, never blurred.
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(bitmap, 0, 0, size, size);
  bitmap.close();
  return pngBytes(canvas);
}

/** The OmniChat mark at any size, e.g. centred on the loading page. */
export function appLogoPart(id: number, name: string, x: number, y: number, size: number): ImagePart {
  const container = new ImageContainerProperty({ containerID: id, containerName: name, xPosition: x, yPosition: y, width: size, height: size, zOrderIndex: id });
  return { container, job: { containerID: id, containerName: name, cacheKey: `omnichat-icon:${size}`, load: () => renderAppIcon(size) } };
}

export function networkIconPart(account: BeeperAccount, id: number, name: string, x: number, y: number, size: number): ImagePart {
  const container = new ImageContainerProperty({ containerID: id, containerName: name, xPosition: x, yPosition: y, width: size, height: size, zOrderIndex: id });
  return {
    container,
    job: { containerID: id, containerName: name, cacheKey: `${networkDisplayName(account)}:${size}`, load: () => renderNetworkIcon(account, size) },
  };
}

export function appIconPart(): ImagePart {
  const container = new ImageContainerProperty({ containerID: 23, containerName: 'omni-icon', xPosition: 8, yPosition: 6, width: 24, height: 24, zOrderIndex: 23 });
  return { container, job: { containerID: 23, containerName: 'omni-icon', cacheKey: 'omnichat-icon', load: renderAppIcon } };
}
