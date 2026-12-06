import type { BeeperChat } from '../../services/beeperClient';

interface ChatListProps {
  chats: BeeperChat[];
  onSelect(chatID: string): void;
}

export function ChatList({ chats, onSelect }: ChatListProps) {
  if (!chats.length) return <div className="empty-state compact"><h3>No conversations here</h3><p>New conversations and archived changes will appear here.</p></div>;
  return (
    <div className="chat-list" role="list">
      {chats.map(chat => {
        const initial = chat.title.trim().charAt(0).toUpperCase() || '?';
        return (
          <button type="button" role="listitem" className="chat-row" key={chat.id} onClick={() => onSelect(chat.id)}>
            <span className="chat-avatar" aria-hidden="true">{initial}</span>
            <span className="chat-row-copy">
              <span className="chat-row-top"><strong>{chat.title}</strong><time>{formatChatTime(chat.lastActivity)}</time></span>
              <span className="chat-preview">{chat.draft?.text ? `Draft: ${chat.draft.text}` : chat.type === 'group' ? 'Group conversation' : 'Open conversation'}</span>
            </span>
            {chat.unreadCount > 0 && <span className="unread-badge" aria-label={`${chat.unreadCount} unread messages`}>{chat.unreadCount}</span>}
          </button>
        );
      })}
    </div>
  );
}

function formatChatTime(value?: string): string {
  const date = new Date(value ?? '');
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  return date.toDateString() === today.toDateString()
    ? date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}
