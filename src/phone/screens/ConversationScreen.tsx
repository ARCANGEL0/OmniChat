import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { BeeperChat, BeeperMessage } from '../../services/beeperClient';
import { formatMessageText } from '../../services/beeperClient';
import { mediaFor, mediaPreview, type MediaInfo } from '../../domain/media';
import type { ReplyTarget } from '../../state/appStore';
import type { BeeperConfig } from '../media';
import { Composer } from '../components/Composer';
import { MessageBubble } from '../components/MessageBubble';
import { MediaViewer } from '../components/MediaViewer';
import { MessageActions, copyText } from '../components/MessageActions';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';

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
  onReply?(message: BeeperMessage): void;
  beeperConfig?: BeeperConfig;
  network?: string;
  hasOlder?: boolean;
  onLoadOlder?(): Promise<void>;
  loading?: boolean;
}

/** Messages from one sender within this window share a cluster. */
const CLUSTER_MS = 5 * 60_000;
/** Distance from the bottom that still counts as "following the newest message". */
const STICKY_PX = 120;
const VIEWABLE = new Set(['image', 'gif', 'video']);

function dayLabel(value: string, now = new Date()): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const day = (input: Date) => new Date(input.getFullYear(), input.getMonth(), input.getDate()).getTime();
  const days = Math.round((day(now) - day(date)) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return date.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
}

export function ConversationScreen({
  chat, messages, draft, onDraftChange, onSend, onBack, onArchive, replyTarget, onClearReply, onReply,
  beeperConfig, network, hasOlder = false, onLoadOlder, loading = false,
}: ConversationScreenProps) {
  const ordered = [...messages].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  const history = useRef<HTMLElement>(null);
  const following = useRef(true);
  const newestRef = useRef<string>();
  const olderAnchor = useRef<number | null>(null);
  const [newCount, setNewCount] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [viewing, setViewing] = useState<MediaInfo>();
  const [acting, setActing] = useState<BeeperMessage>();
  const [loadingOlder, setLoadingOlder] = useState(false);
  const newest = ordered[ordered.length - 1]?.id;

  const scrollToEnd = useCallback(() => {
    const element = history.current;
    if (element) element.scrollTop = element.scrollHeight;
    following.current = true;
    setNewCount(0);
  }, []);

  // Keep the newest message in view, or keep the reader's place after older history loads.
  useLayoutEffect(() => {
    const element = history.current;
    if (!element) return;
    if (olderAnchor.current !== null) {
      element.scrollTop = element.scrollHeight - olderAnchor.current;
      olderAnchor.current = null;
    } else if (newest && newest !== newestRef.current) {
      if (following.current || !newestRef.current) scrollToEnd();
      else setNewCount(count => count + 1);
    }
    newestRef.current = newest;
  }, [newest, ordered.length, scrollToEnd]);

  const onScroll = async () => {
    const element = history.current;
    if (!element) return;
    following.current = element.scrollHeight - element.scrollTop - element.clientHeight < STICKY_PX;
    if (following.current && newCount) setNewCount(0);
    if (element.scrollTop < 80 && hasOlder && onLoadOlder && !loadingOlder) {
      setLoadingOlder(true);
      olderAnchor.current = element.scrollHeight - element.scrollTop;
      try { await onLoadOlder(); } finally { setLoadingOlder(false); }
    }
  };

  useEffect(() => { setMenuOpen(false); setViewing(undefined); setActing(undefined); }, [chat.id]);

  const byID = new Map(ordered.map(message => [message.id, message]));
  const subtitle = chat.type === 'group' ? `Group${chat.participants?.total ? ` · ${chat.participants.total} people` : ''}` : network || 'Conversation';

  return (
    <main className="conversation-shell">
      <header className="conversation-header">
        <button type="button" className="back-button" onClick={onBack} aria-label="Back to conversations"><Icon name="back" /></button>
        <div className="conversation-person">
          <Avatar chat={chat} config={beeperConfig} small />
          <div><h1>{chat.title}</h1><p>{subtitle}{chat.isArchived ? ' · Archived' : ''}</p></div>
        </div>
        <button type="button" className="icon-button" aria-label="Conversation options" aria-expanded={menuOpen} onClick={() => setMenuOpen(open => !open)}><Icon name="more" /></button>
        {menuOpen && <div className="header-menu" role="menu">
          <button type="button" role="menuitem" className="quiet-button" onClick={() => { setMenuOpen(false); onArchive(chat.id, !chat.isArchived); }}>
            {chat.isArchived ? 'Unarchive chat' : 'Archive chat'}
          </button>
        </div>}
      </header>
      <section className="message-history" ref={history} onScroll={() => void onScroll()} aria-label={`Messages with ${chat.title}`}>
        {loadingOlder && <p className="history-status" role="status">Loading older messages…</p>}
        {!ordered.length && (loading
          ? <p className="history-status" role="status">Loading messages…</p>
          : <div className="empty-state"><h2>No messages yet</h2><p>Start the conversation from your phone or glasses.</p></div>)}
        {ordered.map((message, index) => {
          const previous = ordered[index - 1];
          const newDay = !previous || dayLabel(previous.timestamp) !== dayLabel(message.timestamp);
          const clustered = !newDay && previous?.senderID === message.senderID && previous.isSender === message.isSender
            && new Date(message.timestamp).getTime() - new Date(previous.timestamp).getTime() < CLUSTER_MS;
          return <div key={message.id} className="message-group">
            {newDay && <span className="date-chip">{dayLabel(message.timestamp)}</span>}
            <MessageBubble message={message} showSender={chat.type === 'group'} clustered={clustered} beeperConfig={beeperConfig} network={network}
              quoted={message.linkedMessageID ? byID.get(message.linkedMessageID) : undefined}
              onOpenMedia={setViewing} onActions={setActing} />
          </div>;
        })}
        {newCount > 0 && <button type="button" className="primary-button new-messages-pill" onClick={scrollToEnd}>↓ {newCount === 1 ? 'New message' : `${newCount} new messages`}</button>}
      </section>
      <Composer key={`${chat.accountID}:${chat.id}`} chatTitle={chat.title} draft={draft} onDraftChange={onDraftChange} onSend={async text => { await onSend(text); scrollToEnd(); }} replyTarget={replyTarget} onClearReply={onClearReply} />
      {viewing && <MediaViewer media={viewing} config={beeperConfig} onClose={() => setViewing(undefined)} />}
      {acting && (() => {
        const media = mediaFor(acting);
        const text = media ? media.caption : formatMessageText(acting);
        return <MessageActions preview={`${acting.isSender ? 'You' : acting.senderName}: ${mediaPreview(acting)}`}
          canView={Boolean(media && VIEWABLE.has(media.kind))} canCopy={Boolean(text && text !== '[media]')}
          onReply={() => onReply?.(acting)} onView={() => media && setViewing(media)} onCopy={() => copyText(text)} onClose={() => setActing(undefined)} />;
      })()}
    </main>
  );
}
