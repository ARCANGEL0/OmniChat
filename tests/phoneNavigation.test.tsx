import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SetupScreen } from '../src/phone/screens/SetupScreen';
import { NetworksScreen } from '../src/phone/screens/NetworksScreen';
import { ChatListScreen } from '../src/phone/screens/ChatListScreen';
import type { BeeperAccount, BeeperChat } from '../src/services/beeperClient';

const accounts: BeeperAccount[] = [
  { accountID: 'whatsapp-personal', network: 'WhatsApp', bridge: { id: 'local', provider: 'local', type: 'whatsapp' }, status: 'connected', user: { id: 'one', fullName: 'Personal' } },
  { accountID: 'whatsapp-work', network: 'WhatsApp', bridge: { id: 'local', provider: 'local', type: 'whatsapp' }, status: 'connected', user: { id: 'two', fullName: 'Work' } },
];
const chat: BeeperChat = {
  id: 'chat-1', accountID: 'whatsapp-personal', title: 'Maya', type: 'single',
  participants: { items: [], hasMore: false, total: 0 }, lastActivity: '2026-01-01T00:00:00Z',
  unreadCount: 2, isArchived: false, isMuted: false, isPinned: false,
};

describe('phone setup and account navigation', () => {
  it('starts with blank arbitrary-user fields and reports connection failure safely', async () => {
    const onConnect = vi.fn().mockRejectedValue(new Error('Could not reach the configured server'));
    render(<SetupScreen onPair={vi.fn()} onDemo={vi.fn()} direct={{ onConnect }} />);
    fireEvent.click(screen.getByRole('button', { name: /connect to a beeper server directly/i }));
    expect(screen.getByLabelText(/beeper server url/i)).toHaveValue('');
    expect(screen.getByLabelText('API token', { selector: 'input' })).toHaveValue('');

    fireEvent.change(screen.getByLabelText(/beeper server url/i), { target: { value: 'https://beeper.example.test' } });
    fireEvent.change(screen.getByLabelText('API token', { selector: 'input' }), { target: { value: 'secret-token' } });
    fireEvent.click(screen.getByRole('button', { name: /test and connect/i }));

    await waitFor(() => expect(onConnect).toHaveBeenCalledWith('https://beeper.example.test', 'secret-token'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the configured server');
    expect(screen.queryByText('secret-token')).not.toBeInTheDocument();
  });

  it('shows duplicate protocols as separate account tiles', () => {
    const onSelect = vi.fn();
    render(<NetworksScreen accounts={accounts} chats={[chat]} onSelect={onSelect} onOpenSettings={vi.fn()} />);
    expect(screen.getByRole('button', { name: /whatsapp · personal/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /whatsapp · work/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /whatsapp · personal/i }));
    expect(onSelect).toHaveBeenCalledWith('whatsapp-personal');
  });

  it('toggles active and archived chat workspaces for the selected account', () => {
    const onToggleArchive = vi.fn();
    render(<ChatListScreen account={accounts[0]} chats={[chat]} archived={false} onToggleArchive={onToggleArchive} onSelect={vi.fn()} onBack={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /^archived$/i }));
    expect(onToggleArchive).toHaveBeenCalledWith(true);
  });
});
