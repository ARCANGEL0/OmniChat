import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MessageBubble } from '../src/phone/components/MessageBubble';
import { ConversationScreen } from '../src/phone/screens/ConversationScreen';
import type { BeeperChat, BeeperMessage } from '../src/services/beeperClient';

const message = (isSender: boolean, text = 'Hello'): BeeperMessage => ({
  id: isSender ? 'outgoing' : 'incoming', chatID: 'chat-1', accountID: 'whatsapp-main',
  senderID: 'sender', senderName: 'Maya', timestamp: '2026-01-01T12:00:00Z', sortKey: '1',
  type: 'TEXT', text, isSender,
});
const chat: BeeperChat = {
  id: 'chat-1', accountID: 'whatsapp-main', title: 'Maya', type: 'single',
  participants: { items: [], hasMore: false, total: 0 }, lastActivity: '2026-01-01T00:00:00Z',
  unreadCount: 0, isArchived: false, isMuted: false, isPinned: false,
};

describe('phone conversations', () => {
  it('renders incoming left and outgoing right with full long-message content', () => {
    const longText = 'A complete message that must remain readable. '.repeat(12);
    const { rerender } = render(<MessageBubble message={message(false, longText)} showSender />);
    expect(screen.getByTestId('message-incoming')).toHaveAttribute('data-direction', 'incoming');
    expect(screen.getByTestId('message-incoming')).toHaveTextContent(longText);
    expect(screen.getByText('Maya')).toBeInTheDocument();
    rerender(<MessageBubble message={message(true)} showSender={false} />);
    expect(screen.getByTestId('message-outgoing')).toHaveAttribute('data-direction', 'outgoing');
  });

  it('retains the draft and exposes retry after a send failure', async () => {
    const onSend = vi.fn().mockRejectedValueOnce(new Error('Message could not be sent')).mockResolvedValueOnce(undefined);
    render(<ConversationScreen chat={chat} messages={[message(false)]} onSend={onSend} onBack={vi.fn()} onArchive={vi.fn()} />);
    const composer = screen.getByLabelText(/message maya/i);
    fireEvent.change(composer, { target: { value: 'See you at six' } });
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Message could not be sent');
    expect(composer).toHaveValue('See you at six');
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(2));
    expect(onSend).toHaveBeenNthCalledWith(2, 'See you at six');
    expect(composer).toHaveValue('');
  });

  it('does not expose executable attachment URLs', () => {
    const malicious = { ...message(false), attachments: [{ id: 'file', type: 'application/pdf', url: 'javascript:alert(1)', filename: 'Report' }] };
    render(<MessageBubble message={malicious} showSender={false} />);
    expect(screen.getByText('Report').closest('[href]')).toBeNull();
  });

  it('renders img-typed attachments inline once they load', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(new Blob(['png'], { type: 'image/png' })));
    vi.stubGlobal('fetch', fetchMock);
    const createObjectURL = vi.fn(() => 'blob:fixture-image');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL }));
    const photo = { ...message(false, ''), type: 'IMAGE' as const, attachments: [{ id: 'img-typed', type: 'img', srcURL: 'mxc://server/img-typed', fileName: 'beach.jpg' }] };
    render(<MessageBubble message={photo} showSender={false} beeperConfig={{ baseUrl: 'https://beeper.test', token: 'token' }} />);
    expect(await screen.findByRole('img', { name: 'beach.jpg' })).toHaveAttribute('src', 'blob:fixture-image');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://beeper.test/v1/assets/serve?url=mxc%3A%2F%2Fserver%2Fimg-typed');
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer token');
    vi.unstubAllGlobals();
  });

  it('does not carry a draft into a different account or chat', () => {
    const onDraftChange = vi.fn();
    const other = { ...chat, id: 'chat-2', accountID: 'account-b', title: 'Alex' };
    const { rerender } = render(<ConversationScreen chat={chat} messages={[]} draft="Private to A" onDraftChange={onDraftChange} onSend={vi.fn()} onBack={vi.fn()} onArchive={vi.fn()} />);
    expect(screen.getByLabelText(/message maya/i)).toHaveValue('Private to A');
    rerender(<ConversationScreen chat={other} messages={[]} draft="" onDraftChange={onDraftChange} onSend={vi.fn()} onBack={vi.fn()} onArchive={vi.fn()} />);
    expect(screen.getByLabelText(/message alex/i)).toHaveValue('');
  });

  it('archives the current conversation through an explicit action', () => {
    const onArchive = vi.fn();
    render(<ConversationScreen chat={chat} messages={[]} onSend={vi.fn()} onBack={vi.fn()} onArchive={onArchive} />);
    fireEvent.click(screen.getByRole('button', { name: /conversation options/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /^archive chat$/i }));
    expect(onArchive).toHaveBeenCalledWith('chat-1', true);
  });
});
