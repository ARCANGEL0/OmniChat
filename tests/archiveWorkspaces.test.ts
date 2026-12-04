import { describe, expect, it, vi } from 'vitest';
import { AppStore } from '../src/state/appStore';
import type { BeeperChat } from '../src/services/beeperClient';

const chat = (accountID: string, archived = false): BeeperChat => ({
  id: 'chat-1', accountID, title: 'Maya', type: 'single',
  participants: { items: [], hasMore: false, total: 0 },
  lastActivity: '2026-01-01T00:00:00Z', unreadCount: 0,
  isArchived: archived, isMuted: false, isPinned: false,
});

describe('confirmed archive workspaces', () => {
  it('moves a chat to archive and back only after server confirmation', async () => {
    const setChatArchived = vi.fn().mockResolvedValue(undefined);
    const store = new AppStore();
    store.setArchiveClient({ setChatArchived });
    store.setChats('whatsapp-main', false, [chat('whatsapp-main')]);

    await store.setArchiveState('whatsapp-main', 'chat-1', true);
    expect(setChatArchived).toHaveBeenCalledWith('chat-1', true);
    expect(store.chatsFor('whatsapp-main', false)).toHaveLength(0);
    expect(store.chatsFor('whatsapp-main', true)[0].isArchived).toBe(true);

    await store.setArchiveState('whatsapp-main', 'chat-1', false);
    expect(setChatArchived).toHaveBeenLastCalledWith('chat-1', false);
    expect(store.chatsFor('whatsapp-main', false)[0].isArchived).toBe(false);
    expect(store.chatsFor('whatsapp-main', true)).toHaveLength(0);
  });

  it('keeps the original workspace and exposes failure when Beeper rejects', async () => {
    const store = new AppStore();
    store.setArchiveClient({ setChatArchived: vi.fn().mockRejectedValue(new Error('denied')) });
    store.setChats('signal-main', false, [chat('signal-main')]);

    await expect(store.setArchiveState('signal-main', 'chat-1', true)).rejects.toThrow('denied');
    expect(store.chatsFor('signal-main', false)).toHaveLength(1);
    expect(store.chatsFor('signal-main', true)).toHaveLength(0);
    expect(store.archiveStatus('signal-main', 'chat-1')?.status).toBe('failed');
  });

  it('coalesces duplicate taps into one server mutation', async () => {
    let resolve!: () => void;
    const setChatArchived = vi.fn(() => new Promise<void>(done => { resolve = done; }));
    const store = new AppStore();
    store.setArchiveClient({ setChatArchived });
    store.setChats('discord-main', false, [chat('discord-main')]);

    const first = store.setArchiveState('discord-main', 'chat-1', true);
    const second = store.setArchiveState('discord-main', 'chat-1', true);
    expect(setChatArchived).toHaveBeenCalledOnce();
    expect(store.archiveStatus('discord-main', 'chat-1')?.status).toBe('pending');
    resolve();
    await Promise.all([first, second]);
    expect(setChatArchived).toHaveBeenCalledOnce();
  });

  it('does not let delayed paginated responses undo an archive intent', async () => {
    let resolve!: () => void;
    const store = new AppStore();
    store.setArchiveClient({ setChatArchived: vi.fn(() => new Promise<void>(done => { resolve = done; })) });
    store.setChats('telegram-main', false, [chat('telegram-main')]);
    const mutation = store.setArchiveState('telegram-main', 'chat-1', true);

    store.setChats('telegram-main', false, [{ ...chat('telegram-main'), unreadCount: 5 }]);
    store.setChats('telegram-main', true, []);
    expect(store.chatsFor('telegram-main', true)[0].unreadCount).toBe(5);
    resolve();
    await mutation;
    expect(store.chatsFor('telegram-main', false)).toHaveLength(0);
    expect(store.chatsFor('telegram-main', true)).toHaveLength(1);
  });

  it('does not let a realtime update resurrect the old filter during archiving', async () => {
    let resolve!: () => void;
    const store = new AppStore();
    store.setArchiveClient({ setChatArchived: vi.fn(() => new Promise<void>(done => { resolve = done; })) });
    store.setChats('telegram-main', false, [chat('telegram-main')]);

    const mutation = store.setArchiveState('telegram-main', 'chat-1', true);
    store.upsertChat({ ...chat('telegram-main'), unreadCount: 2 });
    expect(store.chatsFor('telegram-main', false)).toHaveLength(0);
    expect(store.chatsFor('telegram-main', true)[0].unreadCount).toBe(2);
    resolve();
    await mutation;
    expect(store.chatsFor('telegram-main', false)).toHaveLength(0);
    expect(store.chatsFor('telegram-main', true)).toHaveLength(1);
    expect(store.archiveStatus('telegram-main', 'chat-1')?.status).toBe('confirmed');
  });
});
