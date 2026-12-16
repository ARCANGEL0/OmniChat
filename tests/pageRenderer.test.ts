import { describe, expect, it, vi } from 'vitest';
import { renderGlassesPage } from '../src/glasses/pageRenderer';
import { StartUpPageCreateResult } from '@evenrealities/even_hub_sdk';
import { buildNetworkListPage } from '../src/glasses/pages/NetworkListPage';
import { buildTranscriptReviewPage } from '../src/glasses/pages/TranscriptReviewPage';
import { buildConversationPage } from '../src/glasses/pages/ConversationPage';

const page = buildNetworkListPage([]);

describe('renderGlassesPage', () => {
  it('creates the initial page once', async () => {
    const bridge = {
      createStartUpPageContainer: vi.fn().mockResolvedValue(StartUpPageCreateResult.success),
      rebuildPageContainer: vi.fn(),
    };
    expect(await renderGlassesPage(bridge, false, page)).toBe('created');
    expect(bridge.rebuildPageContainer).not.toHaveBeenCalled();
  });

  it('rebuilds when a remount finds an existing startup page', async () => {
    const bridge = {
      createStartUpPageContainer: vi.fn().mockResolvedValue(StartUpPageCreateResult.invalid),
      rebuildPageContainer: vi.fn().mockResolvedValue(true),
    };
    expect(await renderGlassesPage(bridge, false, page)).toBe('rebuilt');
    expect(bridge.rebuildPageContainer).toHaveBeenCalledOnce();
  });

  it('strips internal pagination metadata from native rebuild payloads', async () => {
    const bridge = {
      createStartUpPageContainer: vi.fn(),
      rebuildPageContainer: vi.fn().mockResolvedValue(true),
    };
    const transcript = buildTranscriptReviewPage('Short transcript');
    expect(transcript.pageCount).toBe(1);
    await renderGlassesPage(bridge, true, transcript);
    const payload = bridge.rebuildPageContainer.mock.calls[0][0].toJson();
    expect(payload).not.toHaveProperty('pageCount');
    expect(payload.containerTotalNum).toBe(2);
    expect(payload.textObject).toHaveLength(2);
  });

  it('whitelists native fields when a render plan carries image jobs', async () => {
    const bridge = { createStartUpPageContainer: vi.fn(), rebuildPageContainer: vi.fn().mockResolvedValue(true) };
    const renderPlan = { ...page, imageJobs: [{ containerID: 20, cacheKey: 'internal' }] };
    await renderGlassesPage(bridge, true, renderPlan);
    const payload = bridge.rebuildPageContainer.mock.calls[0][0].toJson();
    expect(payload).not.toHaveProperty('imageJobs');
    expect(payload).not.toHaveProperty('pageCount');
  });

  it('upgrades only text when the selected conversation message changes', async () => {
    const bridge = {
      createStartUpPageContainer: vi.fn(),
      rebuildPageContainer: vi.fn().mockResolvedValue(true),
      textContainerUpgrade: vi.fn().mockResolvedValue(true),
    };
    const chat = { id: 'chat', accountID: 'a', title: 'Maya', type: 'single' as const, participants: { items: [], hasMore: false, total: 0 }, unreadCount: 0, isArchived: false, isMuted: false, isPinned: false };
    const messages = ['m1', 'm2'].map((id, index) => ({ id, chatID: 'chat', accountID: 'a', senderID: 's', senderName: 'Maya', timestamp: `2026-01-0${index + 1}T00:00:00Z`, sortKey: String(index), type: 'TEXT' as const, text: id, isSender: false }));
    const previous = buildConversationPage(chat, messages, { selectedMessageID: 'm1' });
    const next = buildConversationPage(chat, messages, { selectedMessageID: 'm2' });
    expect(await renderGlassesPage(bridge, true, next, previous)).toBe('upgraded');
    expect(bridge.rebuildPageContainer).not.toHaveBeenCalled();
  });

  it('uses rebuilds after startup and rejects native failure', async () => {
    const bridge = {
      createStartUpPageContainer: vi.fn(),
      rebuildPageContainer: vi.fn().mockResolvedValue(false),
    };
    await expect(renderGlassesPage(bridge, true, page)).rejects.toThrow('Glasses rebuild failed');
    expect(bridge.createStartUpPageContainer).not.toHaveBeenCalled();
  });
});
