import { describe, expect, it } from 'vitest';
import { clampPageToCanvas } from '../src/glasses/layout';
import { buildConversationRenderPlan } from '../src/glasses/pages/ConversationPage';
import { assertPageContract } from '../src/glasses/layout';
import type { BeeperChat, BeeperMessage } from '../src/services/beeperClient';

const chat: BeeperChat = { id: 'chat', accountID: 'a', title: 'Maya', type: 'single', participants: { items: [], hasMore: false, total: 0 }, lastActivity: '', unreadCount: 0, isArchived: false, isMuted: false, isPinned: false };
const message: BeeperMessage = { id: 'm', chatID: 'chat', accountID: 'a', senderID: 's', senderName: 'Maya', timestamp: '2026-01-01T00:00:00Z', sortKey: '1', type: 'TEXT', text: 'Hello', isSender: false };

describe('canvas normalization', () => {
  it('clamps an overflowing container instead of rejecting the whole page', () => {
    const plan = buildConversationRenderPlan(chat, [message]);
    plan.page.textObject[0].yPosition = 280;
    plan.page.textObject[0].height = 100;
    const normalized = clampPageToCanvas(plan.page);
    expect(normalized.textObject[0].height).toBe(8);
    expect(() => assertPageContract(normalized)).not.toThrow();
  });
});
