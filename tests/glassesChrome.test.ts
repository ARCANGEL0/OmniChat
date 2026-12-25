import { describe, expect, it } from 'vitest';
import { buildNetworkListRenderPlan } from '../src/glasses/pages/NetworkListPage';
import { buildConversationRenderPlan } from '../src/glasses/pages/ConversationPage';
import { buildFocusedMessagePage } from '../src/glasses/pages/FocusedMessagePage';
import { imageJobSignature } from '../src/glasses/imageJobs';
import { assertPageContract } from '../src/glasses/layout';
import { toGlassGlyphs } from '../src/glasses/glassText';
import type { BeeperAccount, BeeperChat, BeeperMessage } from '../src/services/beeperClient';

const account: BeeperAccount = { accountID: 'a', network: 'Discord', status: 'connected', user: { id: 'u', fullName: '日本語のアカウント' } };
const chat: BeeperChat = { id: 'chat', accountID: 'a', title: '日本語のグループ', type: 'group', participants: { items: [], hasMore: false, total: 0 }, lastActivity: '', unreadCount: 2, isArchived: false, isMuted: false, isPinned: false };
const message: BeeperMessage = { id: 'm', chatID: 'chat', accountID: 'a', senderID: 's', senderName: 'Maya', timestamp: '2026-01-01T00:00:00Z', sortKey: '1', type: 'TEXT', text: 'こんにちは', isSender: false };

describe('G2 Unicode chrome and structured lists', () => {
  it('keeps the app icon cached while carousel selection changes', () => {
    const accounts = [account, { ...account, accountID: 'b', user: { id: 'v', fullName: 'Work' } }];
    const first = buildNetworkListRenderPlan(accounts, 0);
    const second = buildNetworkListRenderPlan(accounts, 1);
    assertPageContract(first.page);
    const appIcon = (plan: typeof first) => plan.imageJobs.filter(job => job.cacheKey === 'omnichat-icon');
    expect(imageJobSignature(appIcon(first))).toBe(imageJobSignature(appIcon(second)));
    expect(imageJobSignature(first.imageJobs)).not.toBe(imageJobSignature(second.imageJobs));
  });

  it('puts the clock in the topbar and the mic inside a closed typebox', () => {
    const idle = buildConversationRenderPlan(chat, [message], { now: '12:34' });
    assertPageContract(idle.page);
    expect(idle.page.textObject.find(item => item.containerName === 'topbar')?.content).toContain('12:34');
    const input = idle.page.textObject.find(item => item.containerName === 'input')!;
    expect(input.content).toContain('Tap to start recording');
    const mic = idle.page.imageObject?.find(item => item.containerName === 'mic')!;
    expect(mic.xPosition!).toBeGreaterThan(input.xPosition! + 1);
    expect(mic.yPosition! + mic.height!).toBeLessThan(input.yPosition! + input.height!);
    // Inner height holds one 27px line, so the firmware draws no scroll bar.
    expect(input.height! - 2 * (input.paddingLength! + input.borderWidth!)).toBeGreaterThanOrEqual(27);
    const live = buildConversationRenderPlan(chat, [message], { now: '12:34', recording: true, composer: 'Listening   00:07   ▂▃▅' });
    expect(live.page.textObject.find(item => item.containerName === 'input')?.content).toContain('Listening   00:07');
    expect(live.imageJobs.find(job => job.containerName === 'mic')?.cacheKey).toBe('icon:micLive');
    expect(idle.imageJobs.find(job => job.containerName === 'mic')?.cacheKey).toBe('icon:mic');
  });

  it('keeps focused Unicode text, header, and footer within four images', () => {
    const plan = buildFocusedMessagePage(chat, message, { now: '12:34', recording: true });
    assertPageContract(plan.page);
    expect((plan.page.imageObject ?? []).length).toBeLessThanOrEqual(4);
    expect(plan.page.textObject.find(item => item.containerName === 'clock')?.content).toBe('12:34');
  });

  it('preserves documented G2 cursor, separator, and meter glyphs', () => {
    expect(toGlassGlyphs('▶ ─ ▂ ▃ ▄')).toBe('▶ ─ ▂ ▃ ▄');
  });
});
