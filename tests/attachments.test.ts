import { describe, expect, it } from 'vitest';
import { buildConversationRenderPlan } from '../src/glasses/pages/ConversationPage';
import { assertPageContract } from '../src/glasses/layout';
import type { BeeperChat, BeeperMessage } from '../src/services/beeperClient';

const chat: BeeperChat = { id: 'chat', accountID: 'a', title: 'Maya', type: 'single', participants: { items: [], hasMore: false, total: 0 }, lastActivity: '', unreadCount: 0, isArchived: false, isMuted: false, isPinned: false };
const message: BeeperMessage = { id: 'm', chatID: 'chat', accountID: 'a', senderID: 's', senderName: 'Maya', timestamp: '2026-01-01T00:00:00Z', sortKey: '1', type: 'TEXT', text: 'Check this file', isSender: false };

describe('attachment indicators', () => {
  it('shows a paperclip inside the selected bubble without holding', () => {
    const attached = { ...message, attachments: [{ id: 'file', type: 'img', mimeType: 'image/png', srcURL: 'mxc://image' }] };
    const plan = buildConversationRenderPlan(chat, [attached], { selectedMessageID: 'm' });
    assertPageContract(plan.page);
    expect(plan.page.imageObject?.some(item => item.containerName === 'attachment')).toBe(true);
    expect(plan.imageJobs.some(job => job.containerName === 'attachment')).toBe(true);
    expect(plan.page.textObject.some(item => item.content?.includes('Check this file'))).toBe(true);
  });

  it('fits the attachment and reaction icons within the four-image budget', () => {
    const attached = { ...message, attachments: [{ id: 'file', type: 'img', mimeType: 'image/png', srcURL: 'mxc://image' }], reactions: [{ reactionKey: '✅', participantID: 'u', emoji: true }] };
    const plan = buildConversationRenderPlan(chat, [attached], { selectedMessageID: 'm' });
    assertPageContract(plan.page);
    expect((plan.page.imageObject ?? []).length).toBeLessThanOrEqual(4);
    expect(plan.page.imageObject?.some(item => item.containerName === 'reactions')).toBe(true);
    expect(plan.page.imageObject?.some(item => item.containerName === 'attachment')).toBe(true);
  });

  it('does not add an attachment icon to plain text', () => {
    const plan = buildConversationRenderPlan(chat, [message], { selectedMessageID: 'm' });
    expect(plan.page.imageObject?.some(item => item.containerName === 'attachment')).toBe(false);
  });
});
