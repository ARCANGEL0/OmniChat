import { ImageContainerProperty } from '@evenrealities/even_hub_sdk';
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
  ctx.save();
  ctx.scale(size / 96, size / 96);
  ctx.strokeStyle = ctx.fillStyle = '#fff';
  ctx.lineWidth = 7;
  if (name === 'Telegram') {
    ctx.beginPath();
    ctx.moveTo(8, 45); ctx.lineTo(88, 12); ctx.lineTo(64, 84); ctx.lineTo(45, 58); ctx.lineTo(32, 73); ctx.lineTo(34, 52); ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(34, 52); ctx.lineTo(76, 24); ctx.stroke();
  } else if (name === 'Discord') {
    ctx.beginPath(); ctx.roundRect(14, 24, 68, 52, 20); ctx.fill();
    ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.arc(36, 50, 6, 0, Math.PI * 2); ctx.arc(62, 50, 6, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(49, 52, 22, 0.2, Math.PI - 0.2); ctx.stroke();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(20, 30); ctx.lineTo(8, 14); ctx.moveTo(76, 30); ctx.lineTo(88, 14); ctx.stroke();
  } else if (name === 'WhatsApp') {
    ctx.beginPath(); ctx.arc(48, 46, 35, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(24, 73); ctx.lineTo(18, 88); ctx.lineTo(36, 79); ctx.stroke();
    ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(48, 48, 19, -0.9, 1.8); ctx.stroke();
    ctx.beginPath(); ctx.arc(32, 42, 5, 0, Math.PI * 2); ctx.arc(62, 58, 5, 0, Math.PI * 2); ctx.fill();
  } else if (name === 'Signal') {
    ctx.beginPath(); ctx.arc(48, 48, 36, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(26, 49); ctx.lineTo(42, 65); ctx.lineTo(72, 31); ctx.stroke();
  } else {
    ctx.font = 'bold 58px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(name === 'Beeper' ? 'B' : name.charAt(0), 48, 50);
  }
  ctx.restore();
  return pngBytes(canvas);
}

async function renderAppIcon(): Promise<Uint8Array> {
  const response = await fetch(omniIconUrl);
  if (!response.ok) throw new Error('App icon failed to load');
  const bitmap = await createImageBitmap(await response.blob());
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 24;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(bitmap, 0, 0, 24, 24);
  bitmap.close();
  return pngBytes(canvas);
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
