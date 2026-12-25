import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { formatDuration, type MediaInfo } from '../../domain/media';
import { assetUrl, fetchObjectUrl, useObjectUrl, type BeeperConfig } from '../media';
import { Icon } from './Icon';

/** The widest an inline photo, GIF or video poster grows; stickers stay smaller. */
const MAX_W = 260;
const STICKER_W = 140;

export type OpenMedia = (media: MediaInfo) => void;

interface MediaProps {
  media: MediaInfo;
  config?: BeeperConfig;
  network?: string;
  onOpen?: OpenMedia;
}

/** Size from Beeper's pixel dimensions so the bubble never jumps when the image lands. */
function boxFor(media: MediaInfo): CSSProperties {
  const size = media.attachment?.size;
  const aspect = size?.width && size?.height ? size.width / size.height : media.kind === 'sticker' ? 1 : 4 / 3;
  const width = media.kind === 'sticker' ? STICKER_W : Math.min(MAX_W, Math.max(140, Math.round(MAX_W * Math.min(1, aspect))));
  return { width, aspectRatio: String(Math.max(.5, Math.min(2.4, aspect))) };
}

function Visual({ media, config, onOpen }: MediaProps) {
  const raw = media.kind === 'video' ? media.attachment?.posterImg : media.attachment?.srcURL || media.attachment?.url;
  const image = useObjectUrl(raw, config);
  const label = media.attachment?.fileName || media.caption || media.name;
  const openable = media.kind !== 'sticker' && image.status === 'ready';
  const className = media.kind === 'video' ? 'media-video' : `media-image${media.kind === 'sticker' ? ' media-sticker' : ''}`;
  const body = <>
    {image.status === 'ready'
      ? <img src={image.url} alt={label} loading="lazy" />
      : <span className="media-placeholder skeleton" style={{ width: '100%', height: '100%' }}>{image.status === 'failed' ? `Couldn't load ${media.kind === 'video' ? 'video' : 'image'}` : ''}</span>}
    {media.kind === 'gif' && <span className="media-badge">GIF</span>}
    {media.kind === 'video' && <span className="media-play" aria-hidden="true"><Icon name="play" filled /></span>}
    {media.kind === 'video' && media.durationLabel && <span className="media-badge end">{media.durationLabel}</span>}
  </>;
  return openable && onOpen
    ? <button type="button" className={className} style={boxFor(media)} onClick={() => onOpen(media)} aria-label={`Open ${media.name.toLowerCase()}`}>{body}</button>
    : <span className={className} style={boxFor(media)}>{body}</span>;
}

/** A compact player; the file downloads only when it is first played. */
function AudioPlayer({ media, config }: MediaProps) {
  const [requested, setRequested] = useState(false);
  const source = useObjectUrl(media.attachment?.srcURL || media.attachment?.url, config, requested);
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(media.attachment?.duration ?? 0);

  useEffect(() => {
    if (source.status === 'ready' && requested && audio.current?.paused) void audio.current.play().catch(() => setPlaying(false));
  }, [source.status, requested]);

  const toggle = () => {
    if (!requested) { setRequested(true); return; }
    const element = audio.current;
    if (!element) return;
    if (element.paused) void element.play().catch(() => setPlaying(false)); else element.pause();
  };
  const title = media.kind === 'voice' ? 'Voice message' : media.attachment?.fileName || 'Audio';
  return (
    <div className="audio-player">
      <button type="button" className="audio-toggle" onClick={toggle} aria-label={playing ? `Pause ${title}` : `Play ${title}`} disabled={source.status === 'failed'}>
        <Icon name={playing ? 'pause' : 'play'} filled />
      </button>
      <div className="audio-track">
        <span className="media-name">{title}</span>
        <input type="range" min={0} max={duration || 1} step={0.1} value={Math.min(position, duration || 1)} aria-label={`Seek ${title}`}
          onChange={event => { if (audio.current) audio.current.currentTime = Number(event.target.value); setPosition(Number(event.target.value)); }} />
        <span className="media-meta">
          <span>{source.status === 'failed' ? "Couldn't load audio" : source.status === 'loading' ? 'Loading…' : formatDuration(Math.floor(position))}</span>
          <span>{formatDuration(duration) ?? media.durationLabel ?? '--:--'}</span>
        </span>
      </div>
      {source.url && <audio ref={audio} src={source.url} preload="metadata"
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => { setPlaying(false); setPosition(0); }}
        onTimeUpdate={event => setPosition(event.currentTarget.currentTime)}
        onLoadedMetadata={event => { if (Number.isFinite(event.currentTarget.duration)) setDuration(event.currentTarget.duration); }} />}
    </div>
  );
}

/** Downloads with the token, then hands the file to the WebView. */
function FileChip({ media, config }: MediaProps) {
  const [status, setStatus] = useState<'idle' | 'loading' | 'failed'>('idle');
  const download = async () => {
    const url = assetUrl(media.attachment?.srcURL || media.attachment?.url, config);
    if (!url) { setStatus('failed'); return; }
    setStatus('loading');
    const blobUrl = await fetchObjectUrl(url, config);
    if (!blobUrl) { setStatus('failed'); return; }
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = media.name;
    link.rel = 'noreferrer';
    link.click();
    setStatus('idle');
  };
  const meta = status === 'loading' ? 'Downloading…' : status === 'failed' ? "Couldn't download" : `${media.typeLabel}${media.sizeLabel ? ` · ${media.sizeLabel}` : ''}`;
  return (
    <button type="button" className="media-chip" onClick={() => void download()} aria-label={`Download ${media.name}`}>
      <span className="media-chip-icon type">{media.typeLabel.slice(0, 4)}</span>
      <span className="media-info"><span className="media-name">{media.name}</span><span className="media-meta">{meta}</span></span>
    </button>
  );
}

export function MessageMedia(props: MediaProps) {
  const { media } = props;
  if (media.kind === 'viewOnce') {
    return (
      <div className="media-chip view-once">
        <span className="media-chip-icon"><Icon name="eyeOff" /></span>
        <span className="media-info"><span className="media-name">View once message</span><span className="media-meta">Open it in {props.network || 'the app'} on your phone</span></span>
      </div>
    );
  }
  if (media.kind === 'voice' || media.kind === 'audio') return <AudioPlayer {...props} />;
  if (media.kind === 'file') return <FileChip {...props} />;
  return <Visual {...props} />;
}
