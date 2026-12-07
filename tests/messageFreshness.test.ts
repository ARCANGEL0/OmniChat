import { describe, expect, it } from 'vitest';
import { AppStore } from '../src/state/appStore';
import type { BeeperMessage } from '../src/services/beeperClient';

const message = (id: string, timestamp: string): BeeperMessage => ({
  id, chatID: 'chat', accountID: 'discord', senderID: 's', senderName: 'Maya', timestamp,
  sortKey: timestamp, type: 'TEXT', text: id, isSender: false,
});

describe('Beeper message freshness', () => {
  it('normalizes newest-first API results into chronological order', () => {
    const store = new AppStore();
    store.setMessages('discord', 'chat', [
      message('newest', '2026-01-03T00:00:00Z'),
      message('oldest', '2026-01-01T00:00:00Z'),
      message('middle', '2026-01-02T00:00:00Z'),
    ]);
    expect(store.messagesFor('discord', 'chat').map(item => item.id)).toEqual(['oldest', 'middle', 'newest']);
  });
});
