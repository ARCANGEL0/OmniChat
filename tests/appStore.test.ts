import { describe, expect, it } from 'vitest';
import { AppStore } from '../src/state/appStore';
import type { BeeperChat, BeeperMessage } from '../src/services/beeperClient';

const chat = (accountID: string, archived = false): BeeperChat => ({
  id: 'shared-chat-id',
  accountID,
  title: `${accountID} chat`,
  type: 'single',
  participants: { items: [], hasMore: false, total: 0 },
  lastActivity: '2026-01-01T00:00:00Z',
  unreadCount: 0,
  isArchived: archived,
  isMuted: false,
  isPinned: false,
});

const message = (accountID: string, text: string): BeeperMessage => ({
  id: `message-${accountID}`,
  chatID: 'shared-chat-id',
  accountID,
  senderID: 'sender',
  senderName: 'Sender',
  timestamp: '2026-01-01T00:00:00Z',
  sortKey: '1',
  type: 'TEXT',
  text,
  isSender: false,
});

describe('AppStore account isolation and request generations', () => {
  it('keeps identical chat and message IDs separate across accounts and filters', () => {
    const store = new AppStore();
    store.setChats('whatsapp-one', false, [chat('whatsapp-one')]);
    store.setChats('whatsapp-two', false, [chat('whatsapp-two')]);
    store.setChats('whatsapp-one', true, [chat('whatsapp-one', true)]);
    store.setMessages('whatsapp-one', 'shared-chat-id', [message('whatsapp-one', 'personal')]);
    store.setMessages('whatsapp-two', 'shared-chat-id', [message('whatsapp-two', 'work')]);

    expect(store.chatsFor('whatsapp-one', false)[0].title).toBe('whatsapp-one chat');
    expect(store.chatsFor('whatsapp-two', false)[0].title).toBe('whatsapp-two chat');
    expect(store.chatsFor('whatsapp-one', true)[0].isArchived).toBe(true);
    expect(store.messagesFor('whatsapp-one', 'shared-chat-id')[0].text).toBe('personal');
    expect(store.messagesFor('whatsapp-two', 'shared-chat-id')[0].text).toBe('work');
    expect(store.chatsFor('whatsapp-one', false)).not.toBe(store.chatsFor('whatsapp-one', true));
  });

  it('rejects stale request completions independently by scope', () => {
    const store = new AppStore();
    const first = store.beginRequest('chats:whatsapp-one:false');
    const latest = store.beginRequest('chats:whatsapp-one:false');
    const otherAccount = store.beginRequest('chats:whatsapp-two:false');

    expect(store.isLatestRequest('chats:whatsapp-one:false', first)).toBe(false);
    expect(store.isLatestRequest('chats:whatsapp-one:false', latest)).toBe(true);
    expect(store.isLatestRequest('chats:whatsapp-two:false', otherAccount)).toBe(true);
  });
});
