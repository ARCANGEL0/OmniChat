import { PlatformIcon } from '../../components/PlatformIcon';
import type { NetworkDestination } from '../../domain/networks';

interface NetworkPillsProps {
  networks: NetworkDestination[];
  selectedAccountID?: string;
  onSelect(accountID: string): void;
}

export function NetworkPills({ networks, selectedAccountID, onSelect }: NetworkPillsProps) {
  return (
    <div className="network-pills" role="tablist" aria-label="Connected networks">
      {networks.map(network => {
        const selected = network.accountID === selectedAccountID;
        return (
          <button
            type="button"
            role="tab"
            key={network.accountID}
            className={`network-pill${selected ? ' selected' : ''}`}
            aria-selected={selected}
            aria-label={`${network.label}${network.unreadCount ? `, ${network.unreadCount} unread` : ''}`}
            onClick={() => onSelect(network.accountID)}
          >
            <span className="pill-icon"><PlatformIcon platformId={network.protocol} size={20} /></span>
            <span className="pill-text">
              <strong>{network.label}</strong>
              <small>{network.status}</small>
            </span>
            {network.unreadCount > 0 && <span className="pill-badge">{network.unreadCount}</span>}
          </button>
        );
      })}
    </div>
  );
}
