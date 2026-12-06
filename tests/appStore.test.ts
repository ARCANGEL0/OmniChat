import { describe, expect, it, vi } from 'vitest';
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
    store.setChats('whatsapp-one', true, [{ ...chat('whatsapp-one', true), id: 'archived-chat-id' }]);
    store.setMessages('whatsapp-one', 'shared-chat-id', [message('whatsapp-one', 'personal')]);
    store.setMessages('whatsapp-two', 'shared-chat-id', [message('whatsapp-two', 'work')]);

    expect(store.chatsFor('whatsapp-one', false)[0].title).toBe('whatsapp-one chat');
    expect(store.chatsFor('whatsapp-two', false)[0].title).toBe('whatsapp-two chat');
    expect(store.chatsFor('whatsapp-one', true)[0].isArchived).toBe(true);
    expect(store.messagesFor('whatsapp-one', 'shared-chat-id')[0].text).toBe('personal');
    expect(store.messagesFor('whatsapp-two', 'shared-chat-id')[0].text).toBe('work');
    expect(store.chatsFor('whatsapp-one', false)).not.toBe(store.chatsFor('whatsapp-one', true));
  });

  it('clears account data, pending archives, requests, and route on reset', async () => {
    let resolveArchive!: () => void;
    const store = new AppStore();
    store.setArchiveClient({ setChatArchived: vi.fn(() => new Promise<void>(resolve => { resolveArchive = resolve; })) });
    store.setChats('whatsapp-one', false, [chat('whatsapp-one')]);
    store.setMessages('whatsapp-one', 'shared-chat-id', [message('whatsapp-one', 'private')]);
    store.navigate({ type: 'selectAccount', accountID: 'whatsapp-one' });
    const mutation = store.setArchiveState('whatsapp-one', 'shared-chat-id', true);
    store.reset();

    expect(store.getState().route).toEqual({ name: 'networks' });
    expect(store.chatsFor('whatsapp-one', false)).toEqual([]);
    expect(store.messagesFor('whatsapp-one', 'shared-chat-id')).toEqual([]);
    expect(store.archiveStatus('whatsapp-one', 'shared-chat-id')).toBeUndefined();
    expect(store.getState().requests).toEqual({});
    resolveArchive();
    await expect(mutation).resolves.toBeUndefined();
    expect(store.chatsFor('whatsapp-one', false)).toEqual([]);
  });

  it('keeps drafts scoped by account and chat', () => {
    const store = new AppStore();
    store.setDraft('account-a', 'shared-chat', 'Draft for A');
    store.setDraft('account-b', 'shared-chat', 'Draft for B');
    store.setDraft('account-a', 'other-chat', 'Other draft');
    expect(store.draftFor('account-a', 'shared-chat')).toBe('Draft for A');
    expect(store.draftFor('account-b', 'shared-chat')).toBe('Draft for B');
    expect(store.draftFor('account-a', 'other-chat')).toBe('Other draft');
    store.reset();
    expect(store.draftFor('account-a', 'shared-chat')).toBe('');
  });

  it('keeps reply targets scoped by account and chat and clears them explicitly', () => {
    const store = new AppStore();
    expect(store.getState().replyTargets).toEqual({});
    store.setReplyTarget('account-a', 'shared-chat', message('account-a', 'Original <br>text'));
    store.setReplyTarget('account-b', 'shared-chat', message('account-b', 'Other account'));
    store.setReplyTarget('account-a', 'other-chat', { ...message('account-a', 'Other chat'), id: 'other-message' });

    expect(store.replyTargetFor('account-a', 'shared-chat')).toMatchObject({ messageID: 'message-account-a', senderName: 'Sender', text: 'Original\ntext' });
    expect(store.replyTargetFor('account-b', 'shared-chat')?.messageID).toBe('message-account-b');
    expect(store.replyTargetFor('account-a', 'other-chat')?.messageID).toBe('other-message');

    store.clearReplyTarget('account-a', 'shared-chat');
    expect(store.replyTargetFor('account-a', 'shared-chat')).toBeUndefined();
    expect(store.replyTargetFor('account-b', 'shared-chat')).toBeDefined();
    store.reset();
    expect(store.getState().replyTargets).toEqual({});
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
