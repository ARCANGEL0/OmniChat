import { Icon } from './Icon';

type Tab = 'networks' | 'settings';

interface BottomNavProps {
  activeTab: Tab;
  onTabChange(tab: Tab): void;
}

const TABS: Array<{ id: Tab; label: string; icon: 'networks' | 'settings' }> = [
  { id: 'networks', label: 'Networks', icon: 'networks' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];

/** Floating two-tab bar; hidden inside conversations, where the composer owns the bottom. */
export function BottomNav({ activeTab, onTabChange }: BottomNavProps) {
  return (
    <nav className="bottom-nav" aria-label="Main navigation">
      {TABS.map(tab => (
        <button
          key={tab.id}
          type="button"
          className={`bottom-tab${activeTab === tab.id ? ' active' : ''}`}
          onClick={() => onTabChange(tab.id)}
          aria-current={activeTab === tab.id ? 'page' : undefined}
        >
          <Icon name={tab.icon} />
          <span>{tab.label}</span>
        </button>
      ))}
    </nav>
  );
}
