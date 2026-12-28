import type { BeeperAttachment, BeeperChat, BeeperMessage } from '../services/beeperClient';
import { beeperFetch, type BeeperEndpoint } from '../services/beeperTransport';

export function imageAttachmentFor(message: BeeperMessage): BeeperAttachment | undefined {
  return message.attachments?.find(attachment =>
    attachment.type.toLowerCase() === 'img' || attachment.type.toLowerCase().includes('image')
    || attachment.mimeType?.toLowerCase().startsWith('image/') || attachment.isGif);
}

/** Resolve Beeper/local/CDN assets through the configured server's authenticated serve route. */
export function resolveBeeperAssetUrl(raw: string, baseUrl: string): string {
  const root = baseUrl.replace(/\/v1\/?$/, '').replace(/\/$/, '');
  if (raw.startsWith('/')) return `${root}${raw}`;
  if (/^[a-zA-Z]:[\\/]/.test(raw)) raw = `file:///${raw.replace(/\\/g, '/')}`;
  if (/^(mxc|localmxc):\/\//i.test(raw) || /^https?:\/\//i.test(raw) || /^file:\/\//i.test(raw)) {
    return `${root}/v1/assets/serve?url=${encodeURIComponent(raw)}`;
  }
  return raw;
}

export function avatarUrlForChat(chat: BeeperChat): string | undefined {
  const raw = chat.imgURL || chat.participants?.items?.find(person => !person.isSelf && person.imgURL)?.imgURL;
  return raw && /^[a-zA-Z]:[\\/]/.test(raw) ? `file:///${raw.replace(/\\/g, '/')}` : raw;
}

export async function loadAssetBitmap(
  raw: string,
  config: BeeperEndpoint,
  fetchImpl: typeof fetch = fetch,
): Promise<ImageBitmap> {
  const url = new URL(resolveBeeperAssetUrl(raw, config.baseUrl));
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('Unsupported image URL');
  const response = await beeperFetch(config, url.toString(), {}, fetchImpl);
  if (!response.ok) throw new Error(`Image download failed (${response.status})`);
  return createImageBitmap(await response.blob());
}

export async function loadMessageImage(
  attachment: BeeperAttachment,
  config: BeeperEndpoint,
  fetchImpl: typeof fetch = fetch,
): Promise<ImageBitmap> {
  const raw = attachment.srcURL || attachment.url || attachment.thumbnailUrl;
  if (!raw) throw new Error('Image has no downloadable asset');
  return loadAssetBitmap(raw, config, fetchImpl);
}
