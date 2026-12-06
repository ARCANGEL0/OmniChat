import { describe, expect, it, vi } from 'vitest';
import { assertPageContract } from '../src/glasses/layout';
import { renderGlassesPage } from '../src/glasses/pageRenderer';
import { buildNetworkListPage, networkLabel } from '../src/glasses/pages/NetworkListPage';
import { ListContainerProperty, ListItemContainerProperty } from '@evenrealities/even_hub_sdk';
import { buildChatListPage, chatLabel } from '../src/glasses/pages/ChatListPage';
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

// A list page built directly, to keep the validator's list rules covered.
const legacyListContainer = (itemName: string[]) => new ListContainerProperty({
  containerID: 2, containerName: 'legacy-list', xPosition: 0, yPosition: 48, width: 576, height: 240, isEventCapture: 1, zOrderIndex: 2,
  itemContainer: new ListItemContainerProperty({ itemCount: itemName.length, itemWidth: 0, isItemSelectBorderEn: 1, itemName }),
});
const legacyList = (): PageContract => {
  const page = buildNetworkListPage([]);
  page.textObject = [{ ...page.textObject[0] } as PageContract['textObject'][number]];
  page.imageObject = undefined;
  page.containerTotalNum = 2;
  return page;
};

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
    const label = chatLabel(chat(1));
    expect(new TextEncoder().encode(label).length).toBeLessThanOrEqual(64);
    expect(label.startsWith('A very long group chat')).toBe(true);
  });

  it('normalizes decorative Unicode names into the firmware glyph set within 64 bytes', () => {
    // Small-caps letters plus stacked combining marks: 38 chars but 69 UTF-8 bytes.
    const decorated = 'ᴀ͍̦ʀ́͛ᴄ̗̖ʜ͜ᴀ̩̄ɴͫɢ̞ᴇ̧ʟ̃ᴏ̭ · ʀ̳ᴇ̏ᴀ͍ʟ̦ ᴀᴄᴄᴏᴜɴᴛ ɴᴀᴍᴇ ʜᴇʀᴇ ᴛᴏᴏ';
    const page = buildNetworkListPage([{ ...account, user: { id: 'u', fullName: decorated } }]);
    const label = networkLabel({ ...account, user: { id: 'u', fullName: decorated } });
    expect(new TextEncoder().encode(label).length).toBeLessThanOrEqual(64);
    expect([...label].every(char => char.charCodeAt(0) >= 0x20 && char.charCodeAt(0) <= 0xff)).toBe(true);
    expect(label).toContain('ARCHANGELO');
    expect(hardwareViolations(page)).toEqual([]);
  });

  it('keeps Latin-1 accents readable in message bubbles', () => {
    const page = buildConversationPage(chat(1), [{ ...message(1, false), text: 'Olá, está tudo bem? ✅' }]);
    const bubble = page.textObject.find(item => item.containerName?.startsWith('bub'))!;
    expect(bubble.content).toContain('Olá, está tudo bem?');
  });

  it('rejects labels over 64 bytes even when under 64 characters', () => {
    const bad = { ...legacyList(), listObject: [legacyListContainer(['é'.repeat(40)])] };
    expect(hardwareViolations(bad)[0]).toMatch(/64/);
  });

  it('rejects pages that hardware would reject', () => {
    const bad = { ...legacyList(), listObject: [legacyListContainer(['x'.repeat(65)])] };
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
