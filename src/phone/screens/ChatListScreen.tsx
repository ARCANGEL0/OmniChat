import { PlatformIcon } from '../../components/PlatformIcon';
import type { BeeperAccount, BeeperChat } from '../../services/beeperClient';
import { ChatList } from '../components/ChatList';

interface ChatListScreenProps {
  account: BeeperAccount;
  chats: BeeperChat[];
  archived: boolean;
  onToggleArchive(archived: boolean): void;
  onSelect(chatID: string): void;
  onBack(): void;
}

export function ChatListScreen({ account, chats, archived, onToggleArchive, onSelect, onBack }: ChatListScreenProps) {
  const label = account.network || account.bridge?.type || 'Connected account';
  const visible = chats.filter(chat => chat.accountID === account.accountID && chat.isArchived === archived);
  return (
    <main className="workspace-shell">
      <header className="workspace-header">
        <button type="button" className="back-button" onClick={onBack} aria-label="Back to networks">←<span> Networks</span></button>
        <div className="workspace-title"><PlatformIcon platformId={account.bridge?.type || label} size={25} /><div><h1>{label}</h1><p>{account.user.fullName || account.user.username || account.status || 'Connected'}</p></div></div>
        <button type="button" className={`archive-toggle${archived ? ' active' : ''}`} onClick={() => onToggleArchive(!archived)}>{archived ? 'Show active' : 'Show archived'}</button>
      </header>
      <div className="workspace-caption"><h2>{archived ? 'Archived' : 'Conversations'}</h2><span>{visible.length}</span></div>
      <ChatList chats={visible} onSelect={onSelect} />
    </main>
  );
}
