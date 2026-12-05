import { describe, expect, it, vi } from 'vitest';
import { assertPageContract } from '../src/glasses/layout';
import { renderGlassesPage } from '../src/glasses/pageRenderer';
import { buildNetworkListPage } from '../src/glasses/pages/NetworkListPage';
import { buildChatListPage } from '../src/glasses/pages/ChatListPage';
import { buildConversationPage } from '../src/glasses/pages/ConversationPage';
import { buildVoiceDialogPage } from '../src/glasses/pages/VoiceDialogPage';
import { buildVoiceStatusPage } from '../src/glasses/pages/VoiceStatusPage';
import { buildTranscriptReviewPage } from '../src/glasses/pages/TranscriptReviewPage';
import type { BeeperAccount, BeeperChat, BeeperMessage } from '../src/services/beeperClient';
import type { PageContract } from '../src/glasses/pageContract';

const longName = 'A very long group chat title that keeps going well beyond what the firmware list accepts 🚀🔥';
const account: BeeperAccount = { accountID: 'discord-main', network: 'Discord', status: 'connected', user: { id: 'u', fullName: longName } };
const chat = (index: number, extra: Partial<BeeperChat> = {}): BeeperChat => ({
  id: `chat-${index}`, accountID: 'discord-main', title: `${longName} ${index}`, type: 'group',
  participants: { items: [], hasMore: false, total: 0 }, lastActivity: '2026-01-01T00:00:00Z',
  unreadCount: 3, isArchived: false, isMuted: false, isPinned: false, ...extra,
});
const message = (index: number, isSender: boolean): BeeperMessage => ({
  id: `m${index}`, chatID: 'chat-1', accountID: 'discord-main', senderID: isSender ? 'self' : 'other',
  senderName: isSender ? 'Me' : 'Maya', timestamp: '2026-01-01T00:00:00Z', sortKey: String(index),
  type: 'TEXT', text: `Message ${index} `.repeat(30), isSender,
});

function hardwareViolations(page: PageContract): string[] {
  try { assertPageContract(page); return []; } catch (error) { return [(error as Error).message]; }
}

const pages: Array<[string, PageContract]> = [
  ['networks', buildNetworkListPage(Array.from({ length: 25 }, (_, i) => ({ ...account, accountID: `a${i}` })))],
  ['networks-empty', buildNetworkListPage([])],
  ['chats', buildChatListPage(account, Array.from({ length: 40 }, (_, i) => chat(i)), false)],
  ['chats-empty', buildChatListPage(account, [], true)],
  ['conversation', buildConversationPage(chat(1), [message(1, false), message(2, true), message(3, false)])],
  ['conversation-empty', buildConversationPage(chat(1), [])],
  ['voice-dialog', buildVoiceDialogPage()],
  ['voice-status', buildVoiceStatusPage('Transcribing…')],
  ['transcript', buildTranscriptReviewPage('word '.repeat(600))],
];

describe('G2 hardware page contract', () => {
  it.each(pages)('%s page satisfies firmware limits', (_name, page) => {
    expect(hardwareViolations(page)).toEqual([]);
  });

  it('never sends a zero z-order, which protobuf drops on hardware', () => {
    for (const [, page] of pages) {
      for (const container of [...page.textObject, ...page.listObject]) expect(container.zOrderIndex).toBeGreaterThan(0);
    }
  });

  it('limits list labels to the 64-character firmware cap', () => {
    const page = buildChatListPage(account, [chat(1)], false);
    const label = page.listObject[0].itemContainer!.itemName![0];
    expect(label.length).toBeLessThanOrEqual(64);
    expect(label.startsWith('A very long group chat')).toBe(true);
  });

  it('rejects pages that hardware would reject', () => {
    const bad = buildNetworkListPage([account]);
    bad.listObject[0].itemContainer!.itemName = ['x'.repeat(65)];
    expect(hardwareViolations(bad)[0]).toMatch(/64/);
  });
});

describe('native call timeout', () => {
  it('fails a hung rebuild instead of blocking the render queue', async () => {
    vi.useFakeTimers();
    const bridge = { createStartUpPageContainer: vi.fn(), rebuildPageContainer: vi.fn(() => new Promise<boolean>(() => undefined)) };
    const pending = renderGlassesPage(bridge, true, buildNetworkListPage([]));
    const assertion = expect(pending).rejects.toThrow(/timed out/);
    await vi.advanceTimersByTimeAsync(10_000);
    await assertion;
    vi.useRealTimers();
  });
});
