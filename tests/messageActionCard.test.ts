import { describe, expect, it } from 'vitest';
import { buildMessageActionCardPage, messageActionAt } from '../src/glasses/pages/MessageActionCardPage';
import { buildConversationRenderPlan } from '../src/glasses/pages/ConversationPage';
import { buildChatListRenderPlan } from '../src/glasses/pages/ChatListPage';
import { buildFocusedMessagePage } from '../src/glasses/pages/FocusedMessagePage';
import { assertPageContract } from '../src/glasses/layout';
import type { BeeperAccount, BeeperChat, BeeperMessage } from '../src/services/beeperClient';

const message: BeeperMessage = { id: 'm', chatID: 'chat', accountID: 'a', senderID: 's', senderName: 'Maya', timestamp: '2026-01-01T00:00:00Z', sortKey: '1', type: 'TEXT', text: 'Hello', isSender: false };
const chat: BeeperChat = { id: 'chat', accountID: 'a', title: 'Maya', type: 'single', participants: { items: [], hasMore: false, total: 0 }, lastActivity: '', unreadCount: 0, isArchived: false, isMuted: false, isPinned: false };
const account: BeeperAccount = { accountID: 'a', network: 'WhatsApp', status: 'connected', user: { id: 'u', fullName: 'Personal' } };

describe('message action cards and borderless headers', () => {
  it('offers View message, Reply and Cancel for every message', () => {
    const image = { ...message, type: 'IMAGE' as const, attachments: [{ id: 'img', type: 'img', mimeType: 'image/jpeg', srcURL: 'mxc://image' }] };
    for (const item of [message, image]) {
      const page = buildMessageActionCardPage(chat, item, 0);
      assertPageContract(page);
      const body = page.textObject.find(container => container.isEventCapture === 1)?.content;
      expect(body).toContain('▶ View message');
      expect(body).toContain('Reply');
      expect(body).toContain('Cancel');
      expect(messageActionAt(item, 0)).toBe('viewMessage');
      expect(messageActionAt(item, 1)).toBe('reply');
      expect(messageActionAt(item, 2)).toBe('cancel');
    }
  });

  it('changes the focused image rendering job when zoom changes', () => {
    const image = { ...message, type: 'IMAGE' as const, attachments: [{ id: 'img', type: 'img', mimeType: 'image/jpeg', srcURL: 'mxc://image' }] };
    const plan = buildFocusedMessagePage(chat, image, { zoom: 2 });
    expect(plan.imageJobs.some(job => job.cacheKey.includes('zoom=2'))).toBe(true);
  });

  it('removes boxes from conversation and chat-list headers', () => {
    const conversation = buildConversationRenderPlan(chat, [message]);
    const list = buildChatListRenderPlan(account, [chat], false, 0, null, '12:34');
    expect(conversation.page.textObject.find(item => item.containerName === 'topbar')?.borderWidth).toBe(0);
    expect(list.page.textObject.find(item => item.containerName === 'chat-head')?.borderWidth).toBe(0);
    expect(list.page.textObject.some(item => item.content === 'WhatsApp')).toBe(true);
    expect(list.imageJobs.some(job => job.containerName === 'omni-icon')).toBe(true);
  });
});
