import { PlatformIcon } from '../../components/PlatformIcon';
import type { BeeperAccount, BeeperChat } from '../../services/beeperClient';
import type { BeeperConfig } from '../media';
import { ChatList } from '../components/ChatList';
import { Icon } from '../components/Icon';

interface ChatListScreenProps {
  account: BeeperAccount;
  chats: BeeperChat[];
  archived: boolean;
  loading?: boolean;
  config?: BeeperConfig;
  onToggleArchive(archived: boolean): void;
  onSelect(chatID: string): void;
  onBack(): void;
}

export function ChatListScreen({ account, chats, archived, loading = false, config, onToggleArchive, onSelect, onBack }: ChatListScreenProps) {
  const label = account.network || account.bridge?.type || 'Connected account';
  const visible = chats.filter(chat => chat.accountID === account.accountID && chat.isArchived === archived);
  return (
    <main className="screen">
      <header className="workspace-header">
        <button type="button" className="back-button" onClick={onBack} aria-label="Back to networks"><Icon name="back" /></button>
        <div className="workspace-title">
          <PlatformIcon platformId={account.bridge?.type || label} size={28} />
          <div><h1>{label}</h1><p>{account.user.fullName || account.user.username || 'Connected account'}</p></div>
        </div>
      </header>
      <div className="segmented" role="group" aria-label="Chat filter">
        <button type="button" aria-pressed={!archived} onClick={() => onToggleArchive(false)}>Active</button>
        <button type="button" aria-pressed={archived} onClick={() => onToggleArchive(true)}>Archived</button>
      </div>
      <ChatList chats={visible} config={config} loading={loading} archived={archived} onSelect={onSelect} />
    </main>
  );
}
