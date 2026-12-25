import { useCallback, useEffect, useState } from 'react';
import { formatMessageText, type BeeperMessage, type BeeperAttachment } from '../../services/beeperClient';
import { reactionSummary } from '../../glasses/reactions';

interface MessageBubbleProps {
  message: BeeperMessage;
  showSender: boolean;
  beeperConfig?: { baseUrl: string; token: string } | null;
}

/** Resolve a Beeper attachment URL (mxc://, relative, or absolute) through the authenticated serve route. */
function resolveBeeperAssetUrl(raw: string | undefined, baseUrl: string): string | undefined {
  if (!raw) return undefined;
  const root = baseUrl.replace(/\/v1\/?$/, '').replace(/\/$/, '');
  if (raw.startsWith('/')) return `${root}${raw}`;
  if (/^[a-zA-Z]:[\\/]/.test(raw)) raw = `file:///${raw.replace(/\\/g, '/')}`;
  if (/^(mxc|localmxc):\/\//i.test(raw) || /^https?:\/\//i.test(raw) || /^file:\/\//i.test(raw)) {
    return `${root}/v1/assets/serve?url=${encodeURIComponent(raw)}`;
  }
  return raw;
}

const mediaCache = new Map<string, string>(); // resolved URL -> object URL

async function fetchMediaAsObjectUrl(url: string, token?: string): Promise<string | undefined> {
  if (mediaCache.has(url)) return mediaCache.get(url);
  try {
    const headers: Record<string, string> = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const response = await fetch(url, { headers });
    if (!response.ok) return undefined;
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    mediaCache.set(url, objectUrl);
    return objectUrl;
  } catch {
    return undefined;
  }
}

function isImageAttachment(attachment: BeeperAttachment): boolean {
  const mime = (attachment.mimeType || attachment.type || '').toLowerCase()
  return mime.startsWith('image/') || attachment.isGif || mime.includes('image') || mime === 'm.image'
}

function isAudioAttachment(attachment: BeeperAttachment, message: BeeperMessage): boolean {
  const mime = (attachment.mimeType || attachment.type || '').toLowerCase();
  return mime.startsWith('audio/') || message.type === 'VOICE';
}

export function MessageBubble({ message, showSender, beeperConfig }: MessageBubbleProps) {
  const direction = message.isSender ? 'outgoing' : 'incoming';
  const attachments = message.attachments ?? [];
  const reactions = reactionSummary(message);
  const [mediaUrls, setMediaUrls] = useState<Map<string, string>>(new Map());

  const fetchMedia = useCallback(async () => {
    const next = new Map(mediaUrls);
    for (const attachment of attachments) {
      const key = attachment.id ?? `attachment-${attachments.indexOf(attachment)}`;
      if (next.has(key)) continue;
      const raw = attachment.srcURL || attachment.url || '';
      const url = resolveBeeperAssetUrl(raw, beeperConfig?.baseUrl ?? '');
      if (!url) continue;
      const objectUrl = await fetchMediaAsObjectUrl(url, beeperConfig?.token);
      if (objectUrl) next.set(key, objectUrl);
    }
    setMediaUrls(next);
  }, [attachments, beeperConfig]);

  useEffect(() => {
    void fetchMedia();
  }, [fetchMedia]);

  return (
    <article className={`message-line ${direction}`} data-testid={`message-${direction}`} data-direction={direction}>
      <div className="message-bubble">
        {showSender && !message.isSender && <span className="message-sender">{message.senderName}</span>}
        <>{renderMessageText(message)}</>
        {attachments.map((attachment, index) => {
          const mime = (attachment.mimeType || attachment.type || '').toLowerCase();
          const raw = attachment.srcURL || attachment.url || '';
          const url = resolveBeeperAssetUrl(raw, beeperConfig?.baseUrl ?? '');
          const key = attachment.id ?? `attachment-${index}`;
          const objectUrl = mediaUrls.get(key);
          const name = attachment.filename || attachment.fileName || 'attachment';
          const size = attachment.size ? ` • ${(attachment.size / 1024).toFixed(1)} KB` : '';

          if (isImageAttachment(attachment) && objectUrl) {
            return (
              <div key={key} className="message-media">
                <img className="message-image" src={objectUrl} alt={name} loading="lazy" />
                <p className="media-caption">{name}</p>
              </div>
            );
          }
          if (isAudioAttachment(attachment, message) && objectUrl) {
            const duration = '--:--';
            return (
              <div key={key} className="message-media media-chip audio-chip">
                <span className="doc-icon audio-icon">🔊</span>
                <div className="media-info">
                  <span className="media-name">Audio file</span>
                  <span className="media-meta">{duration}</span>
                </div>
                <audio className="message-audio" controls preload="none" src={objectUrl} />
              </div>
            );
          }
          if (url) {
            return (
              <div key={key} className="message-media media-chip doc-chip">
                <a href={url} target="_blank" rel="noreferrer" className="doc-link">
                  <span className="doc-icon">📄</span>
                  <div className="media-info">
                    <span className="media-name">{name}</span>
                    <span className="media-meta">{mime || 'file'}{size}</span>
                  </div>
                </a>
              </div>
            );
          }
          return <a key={key} className="attachment-link" href={raw} target="_blank" rel="noreferrer">{name}</a>;
        })}
        {!message.text && !attachments.length && message.type !== 'TEXT' && <p className="message-system">{message.type.toLowerCase()} update</p>}
        {reactions.length > 0 && <span className="message-reactions" aria-label="Message reactions">
          {reactions.map(reaction => <span className="message-reaction" key={reaction.key}>{reaction.key}{reaction.count > 1 ? reaction.count : ''}</span>)}
        </span>}
        <time dateTime={message.timestamp}>{formatTime(message.timestamp)}</time>
      </div>
    </article>
  );
}

function renderMessageText(message: BeeperMessage): JSX.Element | null {
  if (!message.text) return null
  const rendered = formatMessageText(message)
  if (rendered === "[media]" || rendered.trim().length === 0) return null
  return <p>{rendered}</p>
}

function formatTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
