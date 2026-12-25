import type { CSSProperties } from 'react';
import { toNetwork } from '../../domain/networks';
import type { BeeperAccount, BeeperChat } from '../../services/beeperClient';
import { PLATFORM_COLORS, PlatformIcon, normalizePlatform } from '../../components/PlatformIcon';
import { OmniChatBrand } from '../components/OmniChatBrand';
import { Icon } from '../components/Icon';

interface NetworksScreenProps {
  accounts: BeeperAccount[];
  chats: BeeperChat[];
  loading?: boolean;
  onSelect(accountID: string): void;
}

const HEALTHY = new Set(['connected', 'backfilling', 'unknown']);

export function NetworksScreen({ accounts, chats, loading = false, onSelect }: NetworksScreenProps) {
  const networks = accounts.map(account => {
    const network = toNetwork(account);
    network.unreadCount = chats.filter(chat => chat.accountID === account.accountID && !chat.isArchived).reduce((sum, chat) => sum + (chat.unreadCount || 0), 0);
    return { network, name: account.network?.trim() || account.bridge?.type || 'Account' };
  });

  return (
    <main className="screen">
      <header className="networks-header">
        <OmniChatBrand compact />
        {networks.length > 0 && <span className="count-badge">{networks.length} {networks.length === 1 ? 'account' : 'accounts'}</span>}
      </header>
      <div className="networks-title">
        <h1>Your networks</h1>
        <p>Choose an account to see its conversations.</p>
      </div>
      {loading && !networks.length ? (
        <ul className="network-grid" aria-label="Loading networks">
          {[0, 1, 2, 3].map(index => <li key={index} className="network-skeleton skeleton" />)}
        </ul>
      ) : networks.length ? (
        <ul className="network-grid" aria-label="Connected networks">
          {networks.map(({ network, name }) => {
            const platform = normalizePlatform(network.protocol);
            const attention = !HEALTHY.has(network.status);
            return (
              <li key={network.accountID}>
                <button
                  type="button"
                  className="network-tile"
                  style={{ '--brand': PLATFORM_COLORS[platform] } as CSSProperties}
                  aria-label={`${network.label}${network.unreadCount ? `, ${network.unreadCount} unread` : ''}${attention ? ', needs attention' : ''}`}
                  onClick={() => onSelect(network.accountID)}
                >
                  <span className="network-icon"><PlatformIcon platformId={network.protocol} size={30} /></span>
                  <span className="network-copy">
                    <strong>{name}</strong>
                    <span>{network.accountLabel || 'Connected account'}</span>
                    {attention && <span className="network-attention">Reconnect in Beeper</span>}
                  </span>
                  {network.unreadCount > 0 && <span className="unread-badge" aria-hidden="true">{network.unreadCount > 99 ? '99+' : network.unreadCount}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <section className="empty-state">
          <span className="empty-icon"><Icon name="networks" /></span>
          <h2>No accounts connected in Beeper Desktop</h2>
          <p>Connect WhatsApp, Signal, Telegram or another network in Beeper Desktop, and it appears here.</p>
        </section>
      )}
    </main>
  );
}
