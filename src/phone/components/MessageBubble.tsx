import { useRef, type MouseEvent } from 'react';
import { formatMessageText, type BeeperMessage } from '../../services/beeperClient';
import { mediaFor, mediaPreview } from '../../domain/media';
import { reactionSummary } from '../../glasses/reactions';
import type { BeeperConfig } from '../media';
import { MessageMedia, type OpenMedia } from './MessageMedia';

interface MessageBubbleProps {
  message: BeeperMessage;
  showSender: boolean;
  clustered?: boolean;
  beeperConfig?: BeeperConfig;
  network?: string;
  quoted?: BeeperMessage;
  onOpenMedia?: OpenMedia;
  onActions?(message: BeeperMessage): void;
}

const LONG_PRESS_MS = 450;

/** Received: <bubble><time>. Sent: <time><bubble>. Media sits inside the bubble with the caption below. */
export function MessageBubble({ message, showSender, clustered = false, beeperConfig, network, quoted, onOpenMedia, onActions }: MessageBubbleProps) {
  const direction = message.isSender ? 'outgoing' : 'incoming';
  const media = mediaFor(message);
  const text = media ? media.caption : textOf(message);
  const reactions = reactionSummary(message);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const visualOnly = media && ['image', 'gif', 'sticker', 'video'].includes(media.kind) && !text && !quoted;
  const bubbleClass = `message-bubble${media ? ' has-media' : ''}${visualOnly && media?.kind === 'sticker' ? ' media-only' : ''}`;

  const press = {
    onPointerDown: () => { timer.current = setTimeout(() => onActions?.(message), LONG_PRESS_MS); },
    onPointerUp: () => clearTimeout(timer.current),
    onPointerLeave: () => clearTimeout(timer.current),
    onContextMenu: (event: MouseEvent) => { event.preventDefault(); clearTimeout(timer.current); onActions?.(message); },
  };

  return (
    <article className={`message-line ${direction}${clustered ? ' clustered' : ''}`} data-testid={`message-${direction}`} data-direction={direction}>
      <div className="message-stack">
        {showSender && !message.isSender && !clustered && <span className="message-sender">{message.senderName}</span>}
        <div className={bubbleClass} {...press}>
          {quoted && <span className="reply-quote"><strong>{quoted.isSender ? 'You' : quoted.senderName || 'Message'}</strong>{mediaPreview(quoted)}</span>}
          {media && <MessageMedia media={media} config={beeperConfig} network={network} onOpen={onOpenMedia} />}
          {text && <p>{text}</p>}
          {!text && !media && message.type !== 'TEXT' && <p className="message-system">{message.type.toLowerCase()} update</p>}
        </div>
        {reactions.length > 0 && <span className="message-reactions" aria-label="Message reactions">
          {reactions.map(reaction => <span className="message-reaction" key={reaction.key}>{reaction.key}{reaction.count > 1 ? ` ${reaction.count}` : ''}</span>)}
        </span>}
      </div>
      <time className="message-time" dateTime={message.timestamp}>{formatTime(message.timestamp)}</time>
    </article>
  );
}

function textOf(message: BeeperMessage): string {
  if (!message.text) return '';
  const rendered = formatMessageText(message);
  return rendered === '[media]' ? '' : rendered.trim() ? rendered : '';
}

function formatTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
