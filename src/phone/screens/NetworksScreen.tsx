import { toNetwork } from '../../domain/networks';
import type { BeeperAccount, BeeperChat } from '../../services/beeperClient';
import { NetworkRail } from '../components/NetworkRail';
import { OmniChatBrand } from '../components/OmniChatBrand';

interface NetworksScreenProps {
  accounts: BeeperAccount[];
  chats: BeeperChat[];
  selectedAccountID?: string;
  onSelect(accountID: string): void;
  onOpenSettings(): void;
  onLogout?(): void;
}

export function NetworksScreen({ accounts, chats, selectedAccountID, onSelect, onOpenSettings, onLogout }: NetworksScreenProps) {
  const networks = accounts.map(account => {
    const network = toNetwork(account);
    network.unreadCount = chats.filter(chat => chat.accountID === account.accountID && !chat.isArchived).reduce((sum, chat) => sum + (chat.unreadCount || 0), 0);
    return network;
  });

  return (
    <main className="switchboard-shell">
      <header className="app-header">
        <div><OmniChatBrand compact /><h1>Networks</h1><p>Choose one account. Stay in its conversations.</p></div>
        <div className="header-actions">
          {onLogout && <button type="button" className="quiet-button" onClick={onLogout}>Disconnect</button>}
          <button type="button" className="icon-button" onClick={onOpenSettings} aria-label="Open settings">Settings</button>
        </div>
      </header>
      {networks.length ? (
        <NetworkRail networks={networks} selectedAccountID={selectedAccountID} onSelect={onSelect} />
      ) : (
        <section className="empty-state"><h2>No connected accounts</h2><p>Add an account in Beeper Desktop, then reconnect OmniChat.</p></section>
      )}
    </main>
  );
}
