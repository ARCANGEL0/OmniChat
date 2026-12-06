import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PhoneApp } from '../src/phone/PhoneApp';
import { ConversationScreen } from '../src/phone/screens/ConversationScreen';
import { appStore } from '../src/state/appStore';
import { BeeperClient, type BeeperAccount, type BeeperChat, type BeeperMessage } from '../src/services/beeperClient';

const account: BeeperAccount = { accountID: 'whatsapp-main', network: 'WhatsApp', status: 'connected', user: { id: 'self', fullName: 'Personal' } };
const chat: BeeperChat = { id: 'chat-1', accountID: account.accountID, title: 'Maya', type: 'single', participants: { items: [], hasMore: false, total: 0 }, lastActivity: '2026-01-01T00:00:00Z', unreadCount: 0, isArchived: false, isMuted: false, isPinned: false };
const original: BeeperMessage = { id: 'original-42', chatID: chat.id, accountID: account.accountID, senderID: 'maya', senderName: 'Maya', timestamp: '2026-01-01T00:00:00Z', sortKey: '1', type: 'TEXT', text: 'Original question', isSender: false };

afterEach(() => { appStore.reset(); vi.restoreAllMocks(); vi.unstubAllEnvs(); });

describe('phone quoted replies', () => {
  it('shows the reply preview and clears it explicitly', () => {
    const onClear = vi.fn();
    render(<ConversationScreen chat={chat} messages={[original]} onSend={vi.fn()} onBack={vi.fn()} onArchive={vi.fn()}
      replyTarget={{ messageID: original.id, senderName: 'Maya', text: 'Original question' }} onClearReply={onClear} />);
    expect(screen.getByText(/replying to maya/i)).toBeInTheDocument();
    expect(screen.getAllByText('Original question')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: /clear reply/i }));
    expect(onClear).toHaveBeenCalledOnce();
  });

  it('sends the exact reply ID and clears the target only after success', async () => {
    vi.stubEnv('VITE_OMNICHAT_DEMO', '1');
    const send = vi.spyOn(BeeperClient.prototype, 'sendMessage').mockResolvedValue({ pendingMessageID: 'pending' });
    vi.spyOn(BeeperClient.prototype, 'listMessages').mockResolvedValue({ messages: [original] });
    appStore.restore({ name: 'conversation', accountID: account.accountID, chatID: chat.id });
    appStore.setChats(account.accountID, false, [chat]);
    appStore.setReplyTarget(account.accountID, chat.id, original);

    render(<PhoneApp isLoading={false} isAuthenticated accounts={[account]} chats={[chat]}
      apiConfig={{ baseUrl: 'https://beeper.example.test', token: 'token' }} speechConfig={null}
      onConnect={vi.fn()} onLogout={vi.fn()} onSaveSpeech={vi.fn()} />);

    fireEvent.change(await screen.findByLabelText(/message maya/i), { target: { value: 'Quoted answer' } });
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));
    await waitFor(() => expect(send).toHaveBeenCalledWith(chat.id, { text: 'Quoted answer', replyToMessageID: original.id }));
    await waitFor(() => expect(appStore.replyTargetFor(account.accountID, chat.id)).toBeUndefined());
  });
});
