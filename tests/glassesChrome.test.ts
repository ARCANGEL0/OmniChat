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

  it('adds a clock and mic/cava footer without duplicate page counters', () => {
    const plan = buildConversationRenderPlan(chat, [message], { now: '12:34', recording: true, voiceLevels: [0, 3, 7] });
    assertPageContract(plan.page);
    expect(plan.page.textObject.find(item => item.containerName === 'topbar')?.content).toContain('12:34');
    expect(plan.page.textObject.find(item => item.containerName === 'input')?.width).toBe(572);
    const footer = plan.page.imageObject?.find(item => item.containerName === 'voice-ftr');
    expect((footer?.xPosition ?? 0) + (footer?.width ?? 0)).toBeLessThanOrEqual(574);
    expect((plan.page.imageObject ?? []).length).toBeLessThanOrEqual(4);
    const changed = buildConversationRenderPlan(chat, [message], { now: '12:34', recording: true, voiceLevels: [0, 7, 3] });
    expect(imageJobSignature(plan.imageJobs)).not.toBe(imageJobSignature(changed.imageJobs));
  });

  it('keeps focused Unicode text, header, and footer within four images', () => {
    const plan = buildFocusedMessagePage(chat, message, { now: '12:34', recording: true, voiceLevels: [1, 2, 3] });
    assertPageContract(plan.page);
    expect((plan.page.imageObject ?? []).length).toBeLessThanOrEqual(4);
    expect(plan.page.textObject.find(item => item.containerName === 'clock')?.content).toBe('12:34');
  });

  it('preserves documented G2 cursor, separator, and meter glyphs', () => {
    expect(toGlassGlyphs('▶ ─ ▂ ▃ ▄')).toBe('▶ ─ ▂ ▃ ▄');
  });
});
