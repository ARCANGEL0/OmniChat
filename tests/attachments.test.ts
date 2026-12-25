import { describe, expect, it } from 'vitest';
import { buildConversationRenderPlan } from '../src/glasses/pages/ConversationPage';
import { assertPageContract } from '../src/glasses/layout';
import type { BeeperChat, BeeperMessage } from '../src/services/beeperClient';

const chat: BeeperChat = { id: 'chat', accountID: 'a', title: 'Maya', type: 'single', participants: { items: [], hasMore: false, total: 0 }, lastActivity: '', unreadCount: 0, isArchived: false, isMuted: false, isPinned: false };
const message: BeeperMessage = { id: 'm', chatID: 'chat', accountID: 'a', senderID: 's', senderName: 'Maya', timestamp: '2026-01-01T00:00:00Z', sortKey: '1', type: 'TEXT', text: 'Check this file', isSender: false };

describe('media inside bubbles', () => {
  it('draws a photo inside its bubble with the caption beneath, on every message', () => {
    const attached = { ...message, attachments: [{ id: 'file', type: 'img', mimeType: 'image/png', srcURL: 'mxc://image', size: { width: 640, height: 360 } }] };
    const plan = buildConversationRenderPlan(chat, [attached]);
    assertPageContract(plan.page);
    const bubble = plan.page.textObject.find(item => item.containerName === 'bub0')!;
    const photo = plan.page.imageObject?.find(item => item.containerName === 'media0');
    expect(photo).toMatchObject({ width: 192, height: 108 });
    expect((photo?.xPosition ?? 0)).toBeGreaterThan(bubble.xPosition ?? 0);
    expect((photo?.yPosition ?? 0) + (photo?.height ?? 0)).toBeLessThan((bubble.yPosition ?? 0) + (bubble.height ?? 0));
    expect(bubble.content).toMatch(/^\n{4}Check this file$/);
  });

  it('shows a file icon with name, type and size', () => {
    const file = { ...message, text: '', attachments: [{ id: 'pdf', type: 'unknown', fileName: 'Report.pdf', fileSize: 1258291 }] };
    const plan = buildConversationRenderPlan(chat, [file]);
    expect(plan.imageJobs.find(job => job.containerName === 'media0')?.cacheKey).toBe('icon:file');
    const content = plan.page.textObject.find(item => item.containerName === 'bub0')?.content ?? '';
    expect(content).toContain('Report.pdf');
    expect(content).toContain('PDF · 1.2 MB');
  });

  it('labels view-once media without ever requesting its asset', () => {
    const once = { ...message, text: '', attachments: [{ id: 'once', type: 'img', srcURL: 'mxc://secret', viewOnce: true }] };
    const plan = buildConversationRenderPlan(chat, [once]);
    expect(plan.imageJobs.find(job => job.containerName === 'media0')?.cacheKey).toBe('icon:viewOnce');
    expect(plan.page.textObject.find(item => item.containerName === 'bub0')?.content).toContain('View once message');
  });

  it('fits media and reaction badges within the four-image budget', () => {
    const attached = { ...message, attachments: [{ id: 'file', type: 'img', mimeType: 'image/png', srcURL: 'mxc://image' }], reactions: [{ reactionKey: '✅', participantID: 'u', emoji: true }] };
    const plan = buildConversationRenderPlan(chat, [attached], { selectedMessageID: 'm' });
    assertPageContract(plan.page);
    expect((plan.page.imageObject ?? []).length).toBeLessThanOrEqual(4);
    expect(plan.page.imageObject?.some(item => item.containerName === 'react0')).toBe(true);
    expect(plan.page.imageObject?.some(item => item.containerName === 'media0')).toBe(true);
  });

  it('does not add a media image to plain text', () => {
    const plan = buildConversationRenderPlan(chat, [message], { selectedMessageID: 'm' });
    expect(plan.page.imageObject?.some(item => item.containerName.startsWith('media'))).toBe(false);
  });

  it('moves media to the next page instead of exceeding the image budget', () => {
    const photos = ['a', 'b', 'c', 'd'].map((id, index) => ({ ...message, id, text: '', timestamp: `2026-01-01T00:0${index}:00Z`, attachments: [{ id, type: 'unknown', fileName: `${id}.pdf` }] }));
    const plan = buildConversationRenderPlan(chat, photos);
    assertPageContract(plan.page);
    expect((plan.page.imageObject ?? []).length).toBeLessThanOrEqual(4);
    expect(plan.page.pageCount).toBeGreaterThan(1);
  });
});
