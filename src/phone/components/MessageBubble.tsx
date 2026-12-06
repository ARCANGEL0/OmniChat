import { formatMessageText, type BeeperMessage } from '../../services/beeperClient';
import { reactionSummary } from '../../glasses/reactions';

interface MessageBubbleProps {
  message: BeeperMessage;
  showSender: boolean;
}

export function MessageBubble({ message, showSender }: MessageBubbleProps) {
  const direction = message.isSender ? 'outgoing' : 'incoming';
  const attachments = message.attachments ?? [];
  const reactions = reactionSummary(message);
  return (
    <article className={`message-line ${direction}`} data-testid={`message-${direction}`} data-direction={direction}>
      <div className="message-bubble">
        {showSender && !message.isSender && <span className="message-sender">{message.senderName}</span>}
        {message.text && <p>{formatMessageText(message)}</p>}
        {attachments.map((attachment, index) => {
          const mime = attachment.mimeType || attachment.type || '';
          const url = safeMediaUrl(attachment.url || attachment.srcURL);
          if (mime.startsWith('image/') && url) return <img key={attachment.id || index} className="message-image" src={url} alt={attachment.filename || attachment.fileName || 'Shared image'} />;
          if ((mime.startsWith('audio/') || message.type === 'VOICE') && url) return <audio key={attachment.id || index} className="message-audio" controls preload="none" src={url}>Voice message</audio>;
          return <a key={attachment.id || index} className="attachment-link" href={url} target="_blank" rel="noreferrer">{attachment.filename || attachment.fileName || 'Open attachment'}</a>;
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

function safeMediaUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return ['http:', 'https:', 'blob:'].includes(url.protocol) ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function formatTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
