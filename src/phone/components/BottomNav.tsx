import { OmniChatBrand } from './OmniChatBrand';

interface BottomNavProps {
  activeTab: 'networks' | 'settings';
  onTabChange(tab: 'networks' | 'settings'): void;
  onLogout?(): void;
}

export function BottomNav({ activeTab, onTabChange, onLogout }: BottomNavProps) {
  return (
    <nav className="bottom-nav" aria-label="Main navigation">
      <div className="bottom-nav-brand"><OmniChatBrand compact /></div>
      <div className="bottom-nav-tabs">
        <button
          type="button"
          className={`bottom-tab${activeTab === 'networks' ? ' active' : ''}`}
          onClick={() => onTabChange('networks')}
          aria-current={activeTab === 'networks' ? 'page' : undefined}
        >
          <span className="tab-icon">◈</span>
          <span className="tab-label">Networks</span>
        </button>
        <button
          type="button"
          className={`bottom-tab${activeTab === 'settings' ? ' active' : ''}`}
          onClick={() => onTabChange('settings')}
          aria-current={activeTab === 'settings' ? 'page' : undefined}
        >
          <span className="tab-icon">⚙</span>
          <span className="tab-label">Settings</span>
        </button>
      </div>
      {onLogout && <button type="button" className="bottom-nav-logout" onClick={onLogout} aria-label="Disconnect">⏻</button>}
    </nav>
  );
}
