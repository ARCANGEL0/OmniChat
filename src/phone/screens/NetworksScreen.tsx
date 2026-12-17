import { toNetwork } from '../../domain/networks';
import type { BeeperAccount, BeeperChat } from '../../services/beeperClient';
import { NetworkPills } from '../components/NetworkPills';

interface NetworksScreenProps {
  accounts: BeeperAccount[];
  chats: BeeperChat[];
  selectedAccountID?: string;
  onSelect(accountID: string): void;
}

export function NetworksScreen({ accounts, chats, selectedAccountID, onSelect }: NetworksScreenProps) {
  const networks = accounts.map(account => {
    const network = toNetwork(account);
    network.unreadCount = chats.filter(chat => chat.accountID === account.accountID && !chat.isArchived).reduce((sum, chat) => sum + (chat.unreadCount || 0), 0);
    return network;
  });

  return (
    <main className="networks-screen">
      <div className="networks-header">
        <h1>Your networks</h1>
        <p>Choose an account to focus on its conversations.</p>
      </div>
      {networks.length ? (
        <NetworkPills networks={networks} selectedAccountID={selectedAccountID} onSelect={onSelect} />
      ) : (
        <section className="empty-state"><h2>No connected accounts</h2><p>Add an account in Beeper Desktop, then reconnect OmniChat.</p></section>
      )}
    </main>
  );
}
