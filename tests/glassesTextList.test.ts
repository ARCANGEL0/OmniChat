import { describe, expect, it, vi } from 'vitest';
import { OsEventTypeList } from '@evenrealities/even_hub_sdk';
import { assertPageContract } from '../src/glasses/layout';
import { renderGlassesPage } from '../src/glasses/pageRenderer';
import { reduceGlassesEvent } from '../src/glasses/events';
import { buildNetworkListPage } from '../src/glasses/pages/NetworkListPage';
import { buildChatListPage, buildChatListRenderPlan } from '../src/glasses/pages/ChatListPage';
import { buildConversationPage } from '../src/glasses/pages/ConversationPage';
import { buildVoiceDialogPage } from '../src/glasses/pages/VoiceDialogPage';
import type { BeeperAccount, BeeperChat } from '../src/services/beeperClient';

const account: BeeperAccount = { accountID: 'discord-main', network: 'Discord', status: 'connected', user: { id: 'u', fullName: 'Personal' } };
const chat = (index: number): BeeperChat => ({
  id: `chat-${index}`, accountID: 'discord-main', title: `Channel ${index}`, type: 'group',
  participants: { items: [], hasMore: false, total: 0 }, lastActivity: '2026-01-01T00:00:00Z',
  unreadCount: 0, isArchived: false, isMuted: false, isPinned: false,
});
const body = (page: ReturnType<typeof buildChatListPage>) => page.textObject.find(item => item.isEventCapture === 1)!.content!;

describe('cursor text lists (text containers, no native list containers)', () => {
  it('renders networks as a horizontal logo carousel with no native list container', () => {
    const page = buildNetworkListPage([account, { ...account, accountID: 'wa', network: 'WhatsApp' }], 1);
    expect(page.listObject).toEqual([]);
    assertPageContract(page);
    expect(page.textObject.find(item => item.containerName === 'network-name')?.content).toBe('WhatsApp');
    expect(page.imageObject?.some(item => item.containerName === 'network-center' && item.width === 96)).toBe(true);
  });

  it('shows every chat by windowing around the cursor instead of capping at 20', () => {
    const plan = buildChatListRenderPlan(account, Array.from({ length: 40 }, (_, i) => chat(i)), false, 33);
    assertPageContract(plan.page);
    expect(plan.page.textObject.find(item => item.containerName === 'chat-cursor')?.content).toContain('▶');
    expect(plan.imageJobs.map(job => job.cacheKey).join('|')).toContain('Channel 33');
    expect(plan.imageJobs.map(job => job.cacheKey).join('|')).not.toContain('Channel 0\n');
    expect(plan.page.textObject[0].content).toBe('Discord');
  });

  it('renders the voice dialog choices as a cursor list', () => {
    const page = buildVoiceDialogPage('Choose', 1);
    assertPageContract(page);
    expect(body(page)).toContain('▶ Transcribe');
  });

  it('uses the composer as the event-capture container in conversations', () => {
    const page = buildConversationPage(chat(1), []);
    assertPageContract(page);
    const capture = page.textObject.filter(item => item.isEventCapture === 1);
    expect(capture.map(item => item.containerName)).toEqual(['input']);
    expect(page.textObject.some(item => item.width === 576 && item.height === 288)).toBe(false);
    for (const item of page.textObject) expect(item.zOrderIndex).toBe(item.containerID);
  });
});

describe('cursor list input', () => {
  it('selects the account and chat at the cursor on a tap', () => {
    expect(reduceGlassesEvent({ kind: 'system', index: 2 }, { name: 'networks' })).toEqual({ type: 'selectAccount', index: 2 });
    expect(reduceGlassesEvent({ kind: 'text', eventType: OsEventTypeList.CLICK_EVENT, index: 4 }, { name: 'chats', accountID: 'a', archived: false }))
      .toEqual({ type: 'openChat', index: 4 });
  });
});

describe('flicker-free updates', () => {
  const bridge = () => ({
    createStartUpPageContainer: vi.fn(),
    rebuildPageContainer: vi.fn().mockResolvedValue(true),
    textContainerUpgrade: vi.fn().mockResolvedValue(true),
  });

  it('upgrades text in place when only content changed (cursor move)', async () => {
    const b = bridge();
    const accounts = [account, { ...account, network: 'Telegram' }, { ...account, network: 'WhatsApp' }, { ...account, network: 'Signal' }];
    const previous = buildNetworkListPage(accounts, 1);
    const next = buildNetworkListPage(accounts, 2);
    expect(await renderGlassesPage(b, true, next, previous)).toBe('upgraded');
    expect(b.rebuildPageContainer).not.toHaveBeenCalled();
    expect(b.textContainerUpgrade).toHaveBeenCalled();
  });

  it('rebuilds when the layout changed', async () => {
    const b = bridge();
    expect(await renderGlassesPage(b, true, buildChatListPage(account, [chat(1)], false, 0), buildNetworkListPage([account], 0))).toBe('rebuilt');
    expect(b.textContainerUpgrade).not.toHaveBeenCalled();
  });

  it('falls back to a rebuild when an in-place update is refused', async () => {
    const b = bridge();
    b.textContainerUpgrade.mockResolvedValue(false);
    expect(await renderGlassesPage(b, true, buildNetworkListPage([account, account], 1), buildNetworkListPage([account, account], 0))).toBe('rebuilt');
  });
});
