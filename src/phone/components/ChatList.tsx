import type { BeeperChat } from '../../services/beeperClient';
import { mediaPreview } from '../../domain/media';
import type { BeeperConfig } from '../media';
import { Avatar } from './Avatar';
import { Icon } from './Icon';

interface ChatListProps {
  chats: BeeperChat[];
  config?: BeeperConfig;
  loading?: boolean;
  archived?: boolean;
  onSelect(chatID: string): void;
}

/** `14:02` today, `Yesterday`, a weekday within the week, otherwise `12 Dec`. */
export function relativeTime(value?: string, now = new Date()): string {
  const date = new Date(value ?? '');
  if (Number.isNaN(date.getTime())) return '';
  const day = (input: Date) => new Date(input.getFullYear(), input.getMonth(), input.getDate()).getTime();
  const days = Math.round((day(now) - day(date)) / 86_400_000);
  if (days <= 0) return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (days === 1) return 'Yesterday';
  if (days < 7) return date.toLocaleDateString([], { weekday: 'short' });
  return date.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

function previewLine(chat: BeeperChat): string {
  if (chat.draft?.text) return `Draft: ${chat.draft.text}`;
  const last = chat.preview;
  if (!last) return chat.type === 'group' ? 'Group conversation' : 'No messages yet';
  const who = last.isSender ? 'You: ' : chat.type === 'group' && last.senderName ? `${last.senderName}: ` : '';
  return `${who}${mediaPreview(last)}`;
}

function Row({ chat, config, onSelect }: { chat: BeeperChat; config?: BeeperConfig; onSelect(chatID: string): void }) {
  const unread = chat.unreadCount > 0;
  return (
    <li>
      <button type="button" className={`chat-row${unread ? ' unread' : ''}`} onClick={() => onSelect(chat.id)}
        aria-label={`${chat.title}${unread ? `, ${chat.unreadCount} unread` : ''}`}>
        <Avatar chat={chat} config={config} />
        <span className="chat-row-copy">
          <strong>{chat.title}</strong>
          <span className="chat-preview">{previewLine(chat)}</span>
        </span>
        <span className="chat-row-meta">
          <time dateTime={chat.lastActivity}>{relativeTime(chat.lastActivity)}</time>
          <span className="chat-row-flags">
            {chat.isMuted && <Icon name="muted" />}
            {unread && <span className={`unread-badge${chat.isMuted ? ' muted' : ''}`} aria-hidden="true">{chat.unreadCount > 99 ? '99+' : chat.unreadCount}</span>}
          </span>
        </span>
      </button>
    </li>
  );
}

export function ChatList({ chats, config, loading = false, archived = false, onSelect }: ChatListProps) {
  if (!chats.length && loading) {
    return <div aria-label="Loading conversations">{[0, 1, 2, 3, 4].map(index => <div key={index} className="chat-skeleton"><span className="skeleton" /><span className="skeleton" /></div>)}</div>;
  }
  if (!chats.length) {
    return (
      <div className="empty-state">
        <span className="empty-icon"><Icon name="inbox" /></span>
        <h3>{archived ? 'No archived chats' : 'No conversations yet'}</h3>
        <p>{archived ? 'Chats you archive appear here.' : 'New conversations on this account appear here.'}</p>
      </div>
    );
  }
  const pinned = chats.filter(chat => chat.isPinned && !archived);
  const recent = chats.filter(chat => !chat.isPinned || archived);
  return (
    <>
      {pinned.length > 0 && <>
        <h2 className="section-title">Pinned</h2>
        <ul className="chat-list" aria-label="Pinned conversations">{pinned.map(chat => <Row key={chat.id} chat={chat} config={config} onSelect={onSelect} />)}</ul>
      </>}
      {recent.length > 0 && <>
        {pinned.length > 0 && <h2 className="section-title">Recent</h2>}
        <ul className="chat-list" aria-label={archived ? 'Archived conversations' : 'Conversations'}>{recent.map(chat => <Row key={chat.id} chat={chat} config={config} onSelect={onSelect} />)}</ul>
      </>}
    </>
  );
}
