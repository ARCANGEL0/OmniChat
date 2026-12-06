import type { BeeperAttachment, BeeperMessage } from '../services/beeperClient';

export function imageAttachmentFor(message: BeeperMessage): BeeperAttachment | undefined {
  return message.attachments?.find(attachment =>
    attachment.type.toLowerCase().includes('image') || attachment.mimeType?.toLowerCase().startsWith('image/') || attachment.isGif);
}

export async function loadMessageImage(
  attachment: BeeperAttachment,
  config: { baseUrl: string; token: string },
  fetchImpl: typeof fetch = fetch,
): Promise<ImageBitmap> {
  const raw = attachment.srcURL || attachment.url || attachment.thumbnailUrl;
  if (!raw) throw new Error('Image has no downloadable asset');
  const url = new URL(raw, config.baseUrl);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('Unsupported image URL');
  const sameOrigin = url.origin === new URL(config.baseUrl).origin;
  const response = await fetchImpl(url, { headers: sameOrigin ? { Authorization: `Bearer ${config.token}` } : undefined });
  if (!response.ok) throw new Error(`Image download failed (${response.status})`);
  return createImageBitmap(await response.blob());
}
