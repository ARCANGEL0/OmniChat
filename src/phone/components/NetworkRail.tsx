import { PlatformIcon } from '../../components/PlatformIcon';
import type { NetworkDestination } from '../../domain/networks';

interface NetworkRailProps {
  networks: NetworkDestination[];
  selectedAccountID?: string;
  onSelect(accountID: string): void;
}

export function NetworkRail({ networks, selectedAccountID, onSelect }: NetworkRailProps) {
  return (
    <nav className="network-rail" aria-label="Connected networks">
      {networks.map(network => {
        const selected = network.accountID === selectedAccountID;
        return (
          <button
            type="button"
            key={network.accountID}
            className={`network-destination${selected ? ' selected' : ''}`}
            aria-current={selected ? 'page' : undefined}
            aria-label={`${network.label}${network.unreadCount ? `, ${network.unreadCount} unread` : ''}`}
            onClick={() => onSelect(network.accountID)}
          >
            <span className="network-icon"><PlatformIcon platformId={network.protocol} size={22} /></span>
            <span className="network-copy"><strong>{network.label}</strong><small>{network.status}</small></span>
            {network.unreadCount > 0 && <span className="unread-badge" aria-hidden="true">{network.unreadCount}</span>}
          </button>
        );
      })}
    </nav>
  );
}
