import { useEffect } from 'react';
import type { MediaInfo } from '../../domain/media';
import { useObjectUrl, type BeeperConfig } from '../media';
import { Icon } from './Icon';

/** Full-screen photo, GIF or video. Escape or the close button returns to the chat. */
export function MediaViewer({ media, config, onClose }: { media: MediaInfo; config?: BeeperConfig; onClose(): void }) {
  const source = useObjectUrl(media.attachment?.srcURL || media.attachment?.url, config);
  useEffect(() => {
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  const label = media.caption || media.attachment?.fileName || media.name;
  return (
    <div className="media-viewer" role="dialog" aria-modal="true" aria-label={label}>
      <header>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Close viewer" autoFocus><Icon name="close" /></button>
        <p>{label}</p>
      </header>
      <div className="media-viewer-body">
        {source.status === 'ready'
          ? media.kind === 'video' ? <video src={source.url} controls autoPlay playsInline /> : <img src={source.url} alt={label} />
          : <p className="muted" role="status">{source.status === 'failed' ? `Couldn't load ${media.kind === 'video' ? 'video' : 'image'}` : 'Loading…'}</p>}
      </div>
    </div>
  );
}
