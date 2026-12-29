import { act, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PhoneApp } from '../src/phone/PhoneApp';
import { appStore } from '../src/state/appStore';
import type { BeeperLiveEvent, BeeperTransport } from '../src/services/beeperTransport';

/** A transport that answers every request with an empty page and lets the test send live events. */
function liveTransport() {
  const paths: string[] = [];
  const listeners = new Set<(event: BeeperLiveEvent) => void>();
  const transport: BeeperTransport = {
    request: async path => {
      paths.push(path);
      return Response.json({ items: [], hasMore: false });
    },
    onEvent: listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return { transport, paths, emit: (event: BeeperLiveEvent) => listeners.forEach(listener => listener(event)) };
}

const messageLoads = (paths: string[]) => paths.filter(path => path.startsWith('/v1/chats/chat-1/messages')).length;

afterEach(() => appStore.reset());

describe('live refresh', () => {
  it('reloads the open conversation when Beeper says it changed, and ignores other chats', async () => {
    const live = liveTransport();
    // No accounts, so PhoneApp keeps this route instead of restoring a saved one.
    appStore.restore({ name: 'conversation', accountID: 'whatsapp', chatID: 'chat-1' });
    render(<PhoneApp isLoading={false} isAuthenticated accounts={[]} chats={[]}
      apiConfig={{ baseUrl: 'https://relay.test/beeper', token: 'relay', transport: live.transport }} speechConfig={null}
      connection={{ mode: 'relay', relay: 'ready', beeper: 'ok', live: true }} onConnect={vi.fn()} onLogout={vi.fn()} onSaveSpeech={vi.fn()} />);
    await waitFor(() => expect(messageLoads(live.paths)).toBe(1));

    act(() => live.emit({ type: 'message.upserted', chatID: 'someone-else' }));
    await new Promise(resolve => setTimeout(resolve, 1100));
    expect(messageLoads(live.paths)).toBe(1);

    act(() => live.emit({ type: 'message.upserted', chatID: 'chat-1', ids: ['m9'] }));
    await waitFor(() => expect(messageLoads(live.paths)).toBe(2), { timeout: 2000 });
  });

  it('shows a message from the event itself before the reload comes back', async () => {
    const live = liveTransport();
    appStore.restore({ name: 'conversation', accountID: 'whatsapp', chatID: 'chat-1' });
    render(<PhoneApp isLoading={false} isAuthenticated accounts={[]} chats={[]}
      apiConfig={{ baseUrl: 'https://relay.test/beeper', token: 'relay', transport: live.transport }} speechConfig={null}
      connection={{ mode: 'relay', relay: 'ready', beeper: 'ok', live: true }} onConnect={vi.fn()} onLogout={vi.fn()} onSaveSpeech={vi.fn()} />);
    await waitFor(() => expect(messageLoads(live.paths)).toBe(1));

    const message = (id: string, chatID: string, accountID = 'whatsapp') => ({ id, chatID, accountID, senderID: 'maya', senderName: 'Maya', timestamp: '2026-12-29T10:00:00Z', sortKey: '1', type: 'TEXT', text: 'On my way', isSender: false });
    act(() => live.emit({ type: 'message.upserted', chatID: 'chat-1', ids: ['m1'], entries: [message('m1', 'chat-1'), message('x1', 'other-chat'), message('x2', 'chat-1', 'telegram')] }));
    expect(appStore.messagesFor('whatsapp', 'chat-1').map(item => item.id)).toEqual(['m1']);
  });
});
