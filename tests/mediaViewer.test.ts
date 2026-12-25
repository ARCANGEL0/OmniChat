import { describe, expect, it } from 'vitest';
import { buildAudioPlayerPage, buildMediaInfoPage, transportLine } from '../src/glasses/pages/MediaViewerPage';
import { buildLoadingPage, spinnerFrame } from '../src/glasses/pages/LoadingPage';
import { assertPageContract } from '../src/glasses/layout';
import { renderGlassesPage } from '../src/glasses/pageRenderer';
import { reduceGlassesEvent } from '../src/glasses/events';
import { MENU_VIEW_MESSAGE } from '../src/glasses/menus';
import { mediaFor } from '../src/domain/media';
import { AppStore } from '../src/state/appStore';
import type { BeeperChat, BeeperMessage } from '../src/services/beeperClient';

const chat: BeeperChat = { id: 'c', accountID: 'a', title: 'Maya', type: 'single', participants: { items: [], hasMore: false, total: 0 }, lastActivity: '', unreadCount: 0, isArchived: false, isMuted: false, isPinned: false };
const message = (patch: Partial<BeeperMessage>): BeeperMessage => ({
  id: 'm', chatID: 'c', accountID: 'a', senderID: 's', senderName: 'Maya', timestamp: '2026-12-25T10:07:00Z', sortKey: '1', type: 'TEXT', text: '', isSender: false, ...patch,
});
const voice = message({ type: 'VOICE', attachments: [{ id: 'v', type: 'audio', isVoiceNote: true, duration: 83, srcURL: 'mxc://v' }] });

describe('View message pages', () => {
  it('maps the View message menu item to the viewer intent', () => {
    expect(reduceGlassesEvent({ kind: 'menu', itemID: MENU_VIEW_MESSAGE }, { name: 'conversation', accountID: 'a', chatID: 'c' })).toEqual({ type: 'viewMessage' });
  });

  it('draws a transport line that fills as the note plays', () => {
    expect(transportLine({ position: 0, duration: 83, playing: false, loading: false, blocked: false, failed: false })).toBe(`▷  00:00   ${'─'.repeat(12)}   01:23`);
    expect(transportLine({ position: 41.5, duration: 83, playing: true, loading: false, blocked: false, failed: false })).toBe(`▶  00:41   ${'━'.repeat(6)}${'─'.repeat(6)}   01:23`);
    expect(transportLine({ position: 0, playing: false, loading: true, blocked: false, failed: false }, '01:23')).toContain('01:23');
  });

  it('builds a valid audio player and tells the user when the phone blocks playback', () => {
    const state = { position: 0, duration: 83, playing: false, loading: false, blocked: true, failed: false };
    const plan = buildAudioPlayerPage(chat, voice, mediaFor(voice)!, state, { now: '10:30' });
    assertPageContract(plan.page);
    const body = plan.page.textObject.find(item => item.containerName === 'view-body')?.content ?? '';
    expect(body).toContain('Voice message');
    expect(body).toContain('Maya · 10:07');
    expect(body).toContain('Play it on your phone');
  });

  it('explains files and view-once media can only be opened on the phone', () => {
    const file = message({ attachments: [{ id: 'f', type: 'unknown', fileName: 'app-release.apk', fileSize: 25270000 }] });
    const filePage = buildMediaInfoPage(chat, file, mediaFor(file)!);
    assertPageContract(filePage.page);
    expect(filePage.page.textObject.find(item => item.containerName === 'view-body')?.content).toContain('APK · 24.1 MB');
    const once = message({ attachments: [{ id: 'o', type: 'img', srcURL: 'mxc://secret', viewOnce: true }] });
    const oncePage = buildMediaInfoPage(chat, once, mediaFor(once)!, { network: 'WhatsApp' });
    expect(oncePage.page.textObject.find(item => item.containerName === 'view-body')?.content).toContain('WhatsApp on your phone');
    expect(oncePage.imageJobs.map(job => job.cacheKey)).toEqual(['icon:viewOnce', 'icon:mic']);
  });

  it('shows a video poster with its duration', () => {
    const video = message({ text: 'Sunset', attachments: [{ id: 'clip', type: 'video', duration: 12, posterImg: 'mxc://poster' }] });
    const plan = buildMediaInfoPage(chat, video, mediaFor(video)!);
    assertPageContract(plan.page);
    expect(plan.imageJobs[0].cacheKey).toContain('thumb:clip:video');
    expect(plan.page.textObject.find(item => item.containerName === 'view-body')?.content).toContain('Sunset · 00:12');
  });
});

describe('loading states', () => {
  it('animates by changing text only, so each frame is an in-place update', async () => {
    expect(spinnerFrame(0)).not.toBe(spinnerFrame(1));
    const first = buildLoadingPage('Connecting to Beeper', 0).page;
    const second = buildLoadingPage('Connecting to Beeper', 1).page;
    assertPageContract(first);
    const bridge = { createStartUpPageContainer: async () => 0, rebuildPageContainer: async () => true, textContainerUpgrade: async () => true };
    expect(await renderGlassesPage(bridge as never, true, second, first)).toBe('upgraded');
  });

  it('tracks loading, ready and error per scope and ignores stale requests', () => {
    const store = new AppStore();
    expect(store.loadStateFor('chats:a')).toBeUndefined();
    const stale = store.beginRequest('chats:a');
    const latest = store.beginRequest('chats:a');
    expect(store.loadStateFor('chats:a')).toBe('loading');
    store.finishRequest('chats:a', stale, false);
    expect(store.loadStateFor('chats:a')).toBe('loading');
    store.finishRequest('chats:a', latest, true);
    expect(store.loadStateFor('chats:a')).toBe('ready');
    // A failed background refresh keeps already-loaded data "ready".
    store.finishRequest('chats:a', store.beginRequest('chats:a'), false);
    expect(store.loadStateFor('chats:a')).toBe('ready');
  });
});
