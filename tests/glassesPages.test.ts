import { describe, expect, it } from 'vitest';
import { buildNetworkListPage } from '../src/glasses/pages/NetworkListPage';
import { buildChatListPage } from '../src/glasses/pages/ChatListPage';
import { buildConversationPage } from '../src/glasses/pages/ConversationPage';
import { buildVoiceDialogPage } from '../src/glasses/pages/VoiceDialogPage';
import { buildTranscriptReviewPage } from '../src/glasses/pages/TranscriptReviewPage';
import { menuFor } from '../src/glasses/menus';
import type { BeeperAccount, BeeperChat, BeeperMessage } from '../src/services/beeperClient';

const account: BeeperAccount = { accountID: 'wa-main', network: 'WhatsApp', bridge: { id: 'local', provider: 'local', type: 'whatsapp' }, status: 'connected', user: { id: 'self', fullName: 'Personal' } };
const chat: BeeperChat = { id: 'chat-1', accountID: 'wa-main', title: 'Maya', type: 'single', participants: { items: [], hasMore: false, total: 0 }, lastActivity: '2026-01-01T00:00:00Z', unreadCount: 0, isArchived: false, isMuted: false, isPinned: false };
const message = (isSender: boolean, text: string): BeeperMessage => ({ id: isSender ? 'out' : 'in', chatID: 'chat-1', accountID: 'wa-main', senderID: 'sender', senderName: 'Maya', timestamp: '2026-01-01T00:00:00Z', sortKey: isSender ? '2' : '1', type: 'TEXT', text, isSender });

function assertContract(page: ReturnType<typeof buildNetworkListPage>) {
  const containers = [...page.textObject, ...(page.listObject ?? []), ...(page.imageObject ?? [])];
  expect(page.containerTotalNum).toBe(containers.length);
  expect(containers.length).toBeLessThanOrEqual(12);
  expect(containers.filter(item => item.isEventCapture === 1)).toHaveLength(1);
  expect(new Set(containers.map(item => item.containerID)).size).toBe(containers.length);
  expect(new Set(containers.map(item => item.containerName)).size).toBe(containers.length);
  for (const item of containers) {
    expect(item.containerName!.length).toBeLessThanOrEqual(16);
    expect(item.xPosition! + item.width!).toBeLessThanOrEqual(576);
    expect(item.yPosition! + item.height!).toBeLessThanOrEqual(288);
    expect(item.content?.length ?? 0).toBeLessThanOrEqual(1000);
  }
  const z = containers.map(item => item.zOrderIndex);
  expect(z.every(value => typeof value === 'number')).toBe(true);
  expect(new Set(z).size).toBe(z.length);
}

describe('glasses page contracts', () => {
  it('builds a native account list with a refresh menu', () => {
    const page = buildNetworkListPage([account]);
    assertContract(page);
    expect(page.textObject.find(item => item.containerName === 'network-name')?.content).toBe('WhatsApp');
    expect(page.menuObject?.menuItems?.[0].itemName).toBe('Refresh');
  });

  it('builds account-scoped active and archived chat menus', () => {
    const active = buildChatListPage(account, [chat], false);
    const archived = buildChatListPage(account, [{ ...chat, isArchived: true }], true);
    assertContract(active);
    expect(active.menuObject?.menuItems?.map(item => item.itemName)).toEqual(['Change app', 'Show archived']);
    expect(archived.menuObject?.menuItems?.map(item => item.itemName)).toEqual(['Change app', 'Show active']);
  });

  it('places incoming bubbles left and outgoing right within measured bounds', () => {
    const page = buildConversationPage(chat, [message(false, 'On my way'), message(true, 'See you at six')], { composer: 'Tap to dictate' });
    assertContract(page);
    const incoming = page.textObject.find(item => item.containerName === 'bub0');
    const outgoing = page.textObject.find(item => item.containerName === 'bub1');
    expect(incoming?.content).toBe('On my way');
    expect(outgoing?.content).toBe('See you at six');
    expect(incoming?.xPosition).toBe(0);
    expect((outgoing?.xPosition ?? 0) + (outgoing?.width ?? 0)).toBeGreaterThan(570);
    // Bubbles are sized to their text, not a fixed column.
    expect(incoming?.width).toBeLessThan(200);
    expect(incoming?.borderRadius).toBe(8);
    // Received: <bubble><time>. Sent: <time><bubble>.
    const inTime = page.textObject.find(item => item.containerName === 'time0')!;
    const outTime = page.textObject.find(item => item.containerName === 'time1')!;
    expect(inTime.xPosition).toBeGreaterThan((incoming?.xPosition ?? 0) + (incoming?.width ?? 0));
    expect(outTime.xPosition! + outTime.width!).toBeLessThanOrEqual(outgoing?.xPosition ?? 0);
  });

  it('marks the selected message in text and closes the input frame', () => {
    const page = buildConversationPage(chat, [message(false, 'On my way'), message(true, 'See you at six')], { selectedMessageID: 'in' });
    assertContract(page);
    const input = page.textObject.find(item => item.containerName === 'input');
    expect(input?.borderWidth).toBe(1);
    expect(input?.borderRadius).toBeGreaterThan(0);
    expect(input?.borderColor).toBeGreaterThan(0);
    expect(page.textObject.find(item => item.containerName === 'time0')?.content).toContain('▶');
  });

  it('paginates long messages without exceeding container or character limits', () => {
    const page = buildConversationPage(chat, [message(false, 'Long message content. '.repeat(150))], { composer: 'Tap to dictate' });
    assertContract(page);
    expect(page.textObject.filter(item => item.containerName?.startsWith('bub') && item.borderWidth === 1).length).toBeGreaterThan(0);
  });

  it('makes older conversation pages and both ends of long text reachable', () => {
    const messages = ['first', 'second', 'third', 'fourth', 'latest'].map((text, index) => ({ ...message(index % 2 === 0, text), id: `m-${index}` }));
    const latest = buildConversationPage(chat, messages, { messagePage: 0 });
    const oldest = buildConversationPage(chat, messages, { messagePage: 1 });
    // Up to three messages per page, newest page first.
    expect(latest.pageCount).toBe(2);
    expect(latest.textObject.some(item => item.content?.includes('latest'))).toBe(true);
    expect(latest.textObject.some(item => item.content?.includes('third'))).toBe(true);
    expect(oldest.textObject.some(item => item.content?.includes('first'))).toBe(true);

    const longText = 'BEGIN-UNIQUE ' + 'Long content. '.repeat(150) + ' END-UNIQUE';
    const long = buildConversationPage(chat, [message(false, longText)], { composer: 'Tap' });
    expect(long.pageCount).toBeGreaterThan(1);
    const pages = Array.from({ length: long.pageCount! }, (_, messagePage) =>
      buildConversationPage(chat, [message(false, longText)], { messagePage }));
    const allContent = pages.reverse().flatMap(page => page.textObject
      .filter(item => /^bub\d$/.test(item.containerName ?? '') && item.borderWidth === 1)
      .map(item => item.content)).join('').replace(/\s+/g, '');
    expect(allContent).toBe(longText.replace(/\s+/g, ''));
  });

  it('makes the entire transcript reviewable before sending', () => {
    const transcript = 'START ' + 'transcript content '.repeat(150) + ' END';
    const first = buildTranscriptReviewPage(transcript, 0);
    expect(first.pageCount).toBeGreaterThan(1);
    const last = buildTranscriptReviewPage(transcript, first.pageCount! - 1);
    expect(first.textObject[0].content).toContain('START');
    expect(last.textObject[0].content).toContain('END');
  });

  it('offers explicit audio, transcription, and cancel choices', () => {
    const page = buildVoiceDialogPage();
    assertContract(page);
    expect(page.textObject.find(item => item.isEventCapture === 1)?.content).toBe('▶ Send audio\n  Transcribe\n  Cancel');
  });

  it('uses archive and unarchive labels appropriate to the current chat', () => {
    expect(menuFor({ name: 'conversation', accountID: 'wa-main', chatID: 'chat-1' }, { archived: false }).menuItems?.map(item => item.itemName)).toContain('Archive');
    expect(menuFor({ name: 'conversation', accountID: 'wa-main', chatID: 'chat-1' }, { archived: true }).menuItems?.map(item => item.itemName)).toContain('Unarchive');
  });
});
