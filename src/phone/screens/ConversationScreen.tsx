import type { BeeperChat, BeeperMessage } from '../../services/beeperClient';
import { Composer } from '../components/Composer';
import { MessageBubble } from '../components/MessageBubble';
import type { ReplyTarget } from '../../state/appStore';

interface ConversationScreenProps {
  chat: BeeperChat;
  messages: BeeperMessage[];
  draft?: string;
  onDraftChange?(text: string): void;
  onSend(text: string): Promise<void>;
  onBack(): void;
  onArchive(chatID: string, archived: boolean): void;
  replyTarget?: ReplyTarget;
  onClearReply?(): void;
  beeperConfig?: { baseUrl: string; token: string } | null;
}

export function ConversationScreen({ chat, messages, draft, onDraftChange, onSend, onBack, onArchive, replyTarget, onClearReply, beeperConfig }: ConversationScreenProps) {
  const ordered = [...messages].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  return (
    <main className="conversation-shell">
      <header className="conversation-header">
        <button type="button" className="back-button" onClick={onBack} aria-label="Back to conversations">←</button>
        <div className="conversation-person"><span className="chat-avatar small" aria-hidden="true">{chat.title.charAt(0).toUpperCase()}</span><div><h1>{chat.title}</h1><p>{chat.type === 'group' ? 'Group conversation' : 'Beeper conversation'}{chat.isArchived ? ' · Archived' : ''}</p></div></div>
        <button type="button" className="quiet-button" onClick={() => onArchive(chat.id, !chat.isArchived)}>{chat.isArchived ? 'Unarchive chat' : 'Archive chat'}</button>
      </header>
      <section className="message-history" aria-label={`Messages with ${chat.title}`}>
        {!ordered.length && <div className="empty-state compact"><h2>No messages yet</h2><p>Start the conversation from your phone or glasses.</p></div>}
        {ordered.map((message, index) => {
          const previous = ordered[index - 1];
          const showDate = !previous || previous.timestamp.slice(0, 10) !== message.timestamp.slice(0, 10);
          return <div key={message.id}>
            {showDate && <div className="date-separator"><span>{formatDate(message.timestamp)}</span></div>}
            <MessageBubble message={message} showSender={chat.type === 'group'} beeperConfig={beeperConfig} />
          </div>;
        })}
      </section>
      <Composer key={`${chat.accountID}:${chat.id}`} chatTitle={chat.title} draft={draft} onDraftChange={onDraftChange} onSend={onSend} replyTarget={replyTarget} onClearReply={onClearReply} />
    </main>
  );
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
}
