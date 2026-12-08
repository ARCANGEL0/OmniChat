import { describe, expect, it } from 'vitest';
import { AppStore } from '../src/state/appStore';
import type { BeeperMessage } from '../src/services/beeperClient';

const message = (id: string, timestamp: string): BeeperMessage => ({ id, chatID: 'chat', accountID: 'a', senderID: 's', senderName: 'Maya', timestamp, sortKey: timestamp, type: 'TEXT', text: id, isSender: false });

describe('conversation history pagination', () => {
  it('prepends older messages and keeps the oldest cursor across latest refreshes', () => {
    const store = new AppStore();
    store.setMessages('a', 'chat', [message('B', '2026-01-02T00:00:00Z')], { cursor: 'page-2', hasMore: true });
    store.prependMessages('a', 'chat', [message('A', '2026-01-01T00:00:00Z')], { cursor: 'page-1', hasMore: true });
    expect(store.messagesFor('a', 'chat').map(item => item.id)).toEqual(['A', 'B']);
    expect(store.historyFor('a', 'chat')).toMatchObject({ cursor: 'page-1', hasMore: true });
    store.setMessages('a', 'chat', [message('C', '2026-01-03T00:00:00Z')], { cursor: 'page-2', hasMore: true });
    expect(store.messagesFor('a', 'chat').map(item => item.id)).toEqual(['A', 'B', 'C']);
    expect(store.historyFor('a', 'chat').cursor).toBe('page-1');
    store.prependMessages('a', 'chat', [], { hasMore: false });
    expect(store.historyFor('a', 'chat').hasMore).toBe(false);
  });
});
