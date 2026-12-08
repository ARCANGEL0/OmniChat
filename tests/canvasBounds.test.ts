import { describe, expect, it } from 'vitest';
import { buildConversationRenderPlan } from '../src/glasses/pages/ConversationPage';
import { assertPageContract } from '../src/glasses/layout';
import type { BeeperChat, BeeperMessage } from '../src/services/beeperClient';

const chat: BeeperChat = { id: 'chat', accountID: 'a', title: 'Maya', type: 'single', participants: { items: [], hasMore: false, total: 0 }, lastActivity: '', unreadCount: 0, isArchived: false, isMuted: false, isPinned: false };
const message = (id: string): BeeperMessage => ({ id, chatID: 'chat', accountID: 'a', senderID: 's', senderName: 'Maya', timestamp: '2026-01-01T00:00:00Z', sortKey: id, type: 'TEXT', text: 'A message with several lines that needs extra space for its reaction badge.', isSender: false, reactions: [{ reactionKey: '✅', participantID: 'u', emoji: true }] });

describe('G2 canvas bounds with reacted messages', () => {
  it('packs reaction-bearing bubbles without exceeding 288px', () => {
    const plan = buildConversationRenderPlan(chat, [message('a'), message('b'), message('c')], { selectedMessageID: 'c' });
    expect(() => assertPageContract(plan.page)).not.toThrow();
    for (const container of plan.page.textObject) {
      expect((container.xPosition ?? 0) + (container.width ?? 0)).toBeLessThanOrEqual(576);
      expect((container.yPosition ?? 0) + (container.height ?? 0)).toBeLessThanOrEqual(288);
    }
  });
});
