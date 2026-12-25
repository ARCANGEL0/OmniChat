import { describe, expect, it } from 'vitest';
import { OsEventTypeList } from '@evenrealities/even_hub_sdk';
import { reduceGlassesEvent } from '../src/glasses/events';
import { MENU_CLOSE_FOCUS, MENU_REPLY } from '../src/glasses/menus';
import { assertPageContract } from '../src/glasses/layout';
import { buildConversationPage } from '../src/glasses/pages/ConversationPage';
import { buildFocusedMessagePage } from '../src/glasses/pages/FocusedMessagePage';
import type { BeeperChat, BeeperMessage } from '../src/services/beeperClient';

const chat: BeeperChat = { id: 'chat', accountID: 'account', title: '日本語のグループ', type: 'group', participants: { items: [], hasMore: false, total: 0 }, lastActivity: '', unreadCount: 0, isArchived: false, isMuted: false, isPinned: false };
const message = (extra: Partial<BeeperMessage> = {}): BeeperMessage => ({ id: 'm1', chatID: chat.id, accountID: chat.accountID, senderID: 's', senderName: 'Maya', timestamp: '2026-01-01T12:00:00Z', sortKey: '1', type: 'TEXT', text: 'こんにちは、元気ですか？', isSender: false, ...extra });
const route = { name: 'conversation', accountID: 'account', chatID: 'chat' } as const;

describe('focused message input and pages', () => {
  it('uses hold to toggle focus and does not treat release as recording', () => {
    expect(reduceGlassesEvent({ kind: 'system', eventType: OsEventTypeList.LONG_PRESS_EVENT }, route)).toEqual({ type: 'toggleFocus' });
    expect(reduceGlassesEvent({ kind: 'system', eventType: OsEventTypeList.LONG_PRESS_RELEASE_EVENT }, route)).toBeUndefined();
    expect(reduceGlassesEvent({ kind: 'system', eventType: OsEventTypeList.CLICK_EVENT }, route)).toEqual({ type: 'toggleRecording' });
  });

  it('maps focused Reply and Close menu actions', () => {
    expect(reduceGlassesEvent({ kind: 'menu', itemID: MENU_REPLY }, route)).toEqual({ type: 'reply' });
    expect(reduceGlassesEvent({ kind: 'menu', itemID: MENU_CLOSE_FOCUS }, route)).toEqual({ type: 'closeFocus' });
  });

  it('renders focused Japanese text natively, with no bitmap jobs', () => {
    const plan = buildFocusedMessagePage(chat, message());
    assertPageContract(plan.page);
    expect(plan.imageJobs.filter(job => job.cacheKey.startsWith('m1:'))).toHaveLength(0);
    expect(plan.page.textObject.find(item => item.containerName === 'focus-body')?.content).toContain(message().text);
    expect((plan.page.imageObject ?? []).length).toBeLessThanOrEqual(4);
    expect(plan.page.menuObject?.menuItems?.map(item => item.itemID)).toContain(MENU_REPLY);
  });

  it('still rasterizes scripts the firmware font lacks, within the image budget', () => {
    const plan = buildFocusedMessagePage(chat, message({ text: 'مرحبا بالعالم' }));
    assertPageContract(plan.page);
    const contentJobs = plan.imageJobs.filter(job => job.cacheKey.startsWith('m1:'));
    expect(contentJobs.length).toBeGreaterThan(0);
    expect(contentJobs.length).toBeLessThanOrEqual(2);
    expect((plan.page.imageObject ?? []).length).toBeLessThanOrEqual(4);
  });

  it('renders an actual image attachment with authenticated lazy jobs', () => {
    const plan = buildFocusedMessagePage(chat, message({ type: 'IMAGE', text: '', attachments: [{ id: 'asset', type: 'image', url: 'https://beeper.example.test/asset', mimeType: 'image/jpeg' }] }));
    assertPageContract(plan.page);
    const contentJobs = plan.imageJobs.filter(job => job.cacheKey.startsWith('asset'));
    expect(contentJobs.length).toBeGreaterThan(0);
    expect(contentJobs.length).toBeLessThanOrEqual(2);
    expect(plan.imageJobs[0].cacheKey).toContain('asset');
  });

  it('invalidates focused Unicode bitmaps when message content changes', () => {
    const first = buildFocusedMessagePage(chat, message({ text: 'مرحبا' }));
    const edited = buildFocusedMessagePage(chat, message({ text: 'مرحبا بالعالم' }));
    expect(first.imageJobs.filter(job => job.cacheKey.startsWith('m1:')).map(job => job.cacheKey))
      .not.toEqual(edited.imageJobs.filter(job => job.cacheKey.startsWith('m1:')).map(job => job.cacheKey));
  });

  it('paginates long Latin-1 text by UTF-8 bytes without losing content', () => {
    const text = 'á'.repeat(1400);
    const plan = buildFocusedMessagePage(chat, message({ text }));
    const parts = Array.from({ length: plan.page.pageCount ?? 1 }, (_, part) =>
      buildFocusedMessagePage(chat, message({ text }), { part }).page.textObject.find(item => item.containerName === 'focus-body')?.content ?? '');
    expect(parts.join('')).toBe(text);
  });

  it('keeps the selected whole message visible and highlighted in browse mode', () => {
    const messages = ['one', 'two', 'three', 'four'].map((text, index) => message({ id: `m${index}`, text, sortKey: String(index) }));
    const page = buildConversationPage(chat, messages, { selectedMessageID: 'm1' });
    expect(page.textObject.some(item => item.content?.endsWith('two'))).toBe(true);
    expect(page.textObject.some(item => item.content?.endsWith('one'))).toBe(false);
  });
});
