import { describe, expect, it } from 'vitest';
import { AppStore } from '../src/state/appStore';
import { reactionPart, reactionSummary } from '../src/glasses/reactions';
import { buildConversationRenderPlan } from '../src/glasses/pages/ConversationPage';
import { buildFocusedMessagePage } from '../src/glasses/pages/FocusedMessagePage';
import { assertPageContract } from '../src/glasses/layout';
import type { BeeperChat, BeeperMessage } from '../src/services/beeperClient';

const message: BeeperMessage = {
  id: 'm1', chatID: 'chat', accountID: 'discord', senderID: 's', senderName: 'Maya', timestamp: '2026-01-01T00:00:00Z', sortKey: '1', type: 'TEXT', text: 'Original', isSender: false,
  reactions: [
    { id: 'user-a:✅', participantID: 'user-a', reactionKey: '✅', emoji: true },
    { id: 'user-b:✅', participantID: 'user-b', reactionKey: '✅', emoji: true },
    { id: 'user-c:❤️', participantID: 'user-c', reactionKey: '❤️', emoji: true },
  ],
};
const chat: BeeperChat = { id: 'chat', accountID: 'discord', title: 'Maya', type: 'single', participants: { items: [], hasMore: false, total: 0 }, lastActivity: '', unreadCount: 0, isArchived: false, isMuted: false, isPinned: false };

describe('message reactions', () => {
  it('aggregates real Beeper reaction keys and hides reaction-update events', () => {
    expect(reactionSummary(message)).toEqual([{ key: '✅', count: 2 }, { key: '❤️', count: 1 }]);
    const store = new AppStore();
    store.setMessages('discord', 'chat', [message, { ...message, id: 'reaction-event', type: 'REACTION', reactions: undefined }]);
    expect(store.messagesFor('discord', 'chat').map(item => item.id)).toEqual(['m1']);
  });

  it('adds an emoji badge within the browse and focused image budgets', () => {
    expect(reactionPart(message, 25, 8, 200)?.job.cacheKey).toContain('✅');
    const browse = buildConversationRenderPlan(chat, [message], { selectedMessageID: 'm1' });
    const focused = buildFocusedMessagePage(chat, message);
    assertPageContract(browse.page);
    assertPageContract(focused.page);
    expect((browse.page.imageObject ?? []).length).toBeLessThanOrEqual(4);
    expect((focused.page.imageObject ?? []).length).toBeLessThanOrEqual(4);
    expect(browse.imageJobs.some(job => job.containerName === 'reactions')).toBe(true);
    expect(focused.imageJobs.some(job => job.containerName === 'reactions')).toBe(true);
  });
});
