import { formatMessageText, type BeeperAttachment, type BeeperMessage } from '../services/beeperClient';

export type MediaKind = 'image' | 'gif' | 'sticker' | 'video' | 'voice' | 'audio' | 'file' | 'viewOnce';

/** One message's media as both presenters show it. */
export interface MediaInfo {
  kind: MediaKind;
  /** Absent for view-once media: its asset must never be fetched. */
  attachment?: BeeperAttachment;
  name: string;
  typeLabel: string;
  sizeLabel?: string;
  durationLabel?: string;
  /** Message text shown under the media; empty when there is none. */
  caption: string;
}

const KIND_LABEL: Record<MediaKind, string> = {
  image: 'Photo', gif: 'GIF', sticker: 'Sticker', video: 'Video', voice: 'Voice message', audio: 'Audio', file: 'File', viewOnce: 'View once message',
};

/** MM:SS under an hour, HH:MM:SS from an hour. */
export function formatDuration(seconds: number | undefined): string | undefined {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return undefined;
  const total = Math.round(seconds);
  const pad = (value: number) => String(value).padStart(2, '0');
  const hours = Math.floor(total / 3600);
  const rest = `${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
  return hours ? `${pad(hours)}:${rest}` : rest;
}

export function formatBytes(bytes: number | undefined): string | undefined {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return undefined;
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit++; }
  return `${value.toFixed(1)} ${units[unit]}`;
}

const MIME_LABEL: Record<string, string> = {
  'application/pdf': 'PDF',
  'application/vnd.android.package-archive': 'APK',
  'application/zip': 'ZIP',
  'application/msword': 'DOC',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'DOCX',
};

export function fileTypeLabel(name: string | undefined, mimeType?: string): string {
  const extension = name?.match(/\.([a-z0-9]{1,6})$/i)?.[1];
  if (extension) return extension.toUpperCase();
  return (mimeType && MIME_LABEL[mimeType.toLowerCase()]) || 'File';
}

/**
 * Beeper documents no view-once flag for received messages. This checks the
 * likely shapes; anything it misses degrades to an ordinary attachment.
 */
export function isViewOnce(message: BeeperMessage): boolean {
  const flagged = (value: unknown) => typeof value === 'object' && value !== null
    && ['viewOnce', 'isViewOnce'].some(key => (value as Record<string, unknown>)[key] === true);
  return flagged(message) || (message.attachments ?? []).some(flagged);
}

function kindOf(attachment: BeeperAttachment, message: BeeperMessage): MediaKind {
  const type = (attachment.type || '').toLowerCase();
  const mime = (attachment.mimeType || '').toLowerCase();
  if (attachment.isSticker || message.type === 'STICKER') return 'sticker';
  if (attachment.isGif) return 'gif';
  if (type === 'img' || type.includes('image') || mime.startsWith('image/')) return mime === 'image/gif' ? 'gif' : 'image';
  if (type === 'video' || mime.startsWith('video/')) return 'video';
  if (attachment.isVoiceNote || message.type === 'VOICE') return 'voice';
  if (type === 'audio' || mime.startsWith('audio/')) return 'audio';
  return 'file';
}

function captionOf(message: BeeperMessage): string {
  if (!message.text) return '';
  const text = formatMessageText(message).trim();
  return text === '[media]' ? '' : text;
}

export function mediaFor(message: BeeperMessage): MediaInfo | undefined {
  const caption = captionOf(message);
  if (isViewOnce(message)) {
    return { kind: 'viewOnce', name: KIND_LABEL.viewOnce, typeLabel: KIND_LABEL.viewOnce, caption: '' };
  }
  const attachment = message.attachments?.[0];
  if (!attachment) return undefined;
  const kind = kindOf(attachment, message);
  const fileName = attachment.fileName || attachment.filename;
  return {
    kind,
    attachment,
    name: kind === 'file' ? fileName || 'File' : KIND_LABEL[kind],
    typeLabel: kind === 'file' ? fileTypeLabel(fileName, attachment.mimeType) : KIND_LABEL[kind],
    sizeLabel: formatBytes(attachment.fileSize),
    durationLabel: formatDuration(attachment.duration),
    caption,
  };
}

/** One-line description for chat-list previews and reply quotes. */
export function mediaPreview(message: BeeperMessage): string {
  const media = mediaFor(message);
  if (!media) return captionOf(message) || formatMessageText(message);
  const detail = media.caption || media.durationLabel;
  return detail ? `${media.name} · ${detail}` : media.name;
}
