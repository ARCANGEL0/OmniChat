import '@testing-library/jest-dom/vitest';
import { render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StartUpPageCreateResult } from '@evenrealities/even_hub_sdk';
import { appStore } from '../src/state/appStore';
import { BeeperClient } from '../src/services/beeperClient';
import { MENU_VIEW_MESSAGE } from '../src/glasses/menus';

vi.mock('../src/glasses/voiceFooter', () => ({ renderVoiceFooter: vi.fn().mockResolvedValue(new Uint8Array([1])) }));

let createCalls = 0;
let rebuildCalls = 0;
let lastPage: any;
let pages: any[] = [];
let eventHandler: (event: any) => void;
const bridge = {
  createStartUpPageContainer: vi.fn(page => { createCalls += 1; lastPage = page; pages.push(page); return Promise.resolve(StartUpPageCreateResult.success); }),
  rebuildPageContainer: vi.fn(page => { rebuildCalls += 1; lastPage = page; pages.push(page); return Promise.resolve(true); }),
  onEvenHubEvent: vi.fn(handler => { eventHandler = handler; return vi.fn(); }),
  audioControl: vi.fn().mockResolvedValue(true),
  textContainerUpgrade: vi.fn().mockResolvedValue(true),
  updateImageRawData: vi.fn().mockResolvedValue('success'),
};
let resolveBridge!: (value: typeof bridge) => void;

vi.mock('@evenrealities/even_hub_sdk', async importOriginal => {
  const actual = await importOriginal<typeof import('@evenrealities/even_hub_sdk')>();
  return {
    ...actual,
    waitForEvenAppBridge: vi.fn(() => new Promise(resolve => { resolveBridge = resolve; })),
  };
});

import { GlassesUI } from '../src/glasses/GlassesUI';

describe('glasses native bridge readiness', () => {
  beforeEach(() => {
    createCalls = 0;
    rebuildCalls = 0;
    lastPage = undefined;
    pages = [];
    appStore.reset();
    bridge.createStartUpPageContainer.mockClear();
    bridge.rebuildPageContainer.mockClear();
    bridge.audioControl.mockClear();
    bridge.updateImageRawData.mockClear();
  });
  afterEach(() => { appStore.reset(); vi.restoreAllMocks(); });

  it.each([7, 6])('closes the microphone when the app exits mid-recording (event %i)', async exitType => {
    appStore.restore({ name: 'conversation', accountID: 'discord-main', chatID: 'chat-1' });
    render(<GlassesUI beeperConfig={null} />);
    resolveBridge(bridge);
    await waitFor(() => expect(createCalls).toBe(1));
    await new Promise(resolve => setTimeout(resolve, 50));
    eventHandler({ sysEvent: {} });
    await waitFor(() => expect(bridge.audioControl).toHaveBeenCalledWith(true, expect.anything()));
    bridge.audioControl.mockClear();
    eventHandler({ sysEvent: { eventType: exitType } });
    await waitFor(() => expect(bridge.audioControl).toHaveBeenCalledWith(false, expect.anything()));
  });

  it('creates the initial page after a deferred bridge becomes ready', async () => {
    render(<GlassesUI beeperConfig={null} />);
    expect(bridge.createStartUpPageContainer).not.toHaveBeenCalled();
    resolveBridge(bridge);
    await waitFor(() => expect(createCalls).toBe(1));
  });

  it('renders provided accounts in the native network list', async () => {
    render(<GlassesUI beeperConfig={null} accounts={[{ accountID: 'discord-main', network: 'Discord', status: 'connected', user: { id: 'one', fullName: 'Personal' } }]} />);
    resolveBridge(bridge);
    await new Promise(resolve => setTimeout(resolve, 100));
    expect(pages.some(page => page.textObject.some(item => item.content?.includes('Discord')))).toBe(true);
  });

  it('preserves a phone-opened conversation instead of restoring an older route', async () => {
    appStore.navigate({ type: 'selectAccount', accountID: 'discord-main' });
    appStore.navigate({ type: 'openChat', chatID: 'chat-1' });
    render(<GlassesUI beeperConfig={null} accounts={[{ accountID: 'discord-main', network: 'Discord', status: 'connected', user: { id: 'one', fullName: 'Personal' } }]} />);
    resolveBridge(bridge);
    await new Promise(resolve => setTimeout(resolve, 100));
    expect(lastPage.textObject.some(item => item.containerName === 'topbar')).toBe(true);
  });

  it('opens the selected message on hold and quotes it from the focused menu', async () => {
    appStore.restore({ name: 'conversation', accountID: 'discord-main', chatID: 'chat-1' });
    appStore.setMessages('discord-main', 'chat-1', [{
      id: 'message-1', chatID: 'chat-1', accountID: 'discord-main', senderID: 'maya', senderName: 'Maya',
      timestamp: '2026-01-01T00:00:00Z', sortKey: '1', type: 'TEXT', text: 'Focused body', isSender: false,
    }]);
    render(<GlassesUI beeperConfig={null} />);
    resolveBridge(bridge);
    await new Promise(resolve => setTimeout(resolve, 100));
    eventHandler({ sysEvent: { eventType: 9, eventSource: 2 } });
    await waitFor(() => expect(lastPage.textObject.some(item => item.containerName === 'message-card' && item.content?.includes('Reply'))).toBe(true));
    eventHandler({ menuItemClickEvent: { itemID: 103 } });
    await waitFor(() => expect(appStore.replyTargetFor('discord-main', 'chat-1')?.messageID).toBe('message-1'));
    eventHandler({ sysEvent: { eventType: 10, eventSource: 2 } });
    expect(bridge.audioControl).not.toHaveBeenCalled();
  });

  it('shows the real latest message and follows a newer arrival', async () => {
    const makeMessage = (id: string, timestamp: string) => ({
      id, chatID: 'chat-1', accountID: 'discord-main', senderID: 'maya', senderName: 'Maya',
      timestamp, sortKey: timestamp, type: 'TEXT' as const, text: id, isSender: false,
    });
    appStore.restore({ name: 'conversation', accountID: 'discord-main', chatID: 'chat-1' });
    appStore.setMessages('discord-main', 'chat-1', [makeMessage('newer-B', '2026-01-02T00:00:00Z'), makeMessage('older-A', '2026-01-01T00:00:00Z')]);
    render(<GlassesUI beeperConfig={null} />);
    resolveBridge(bridge);
    await waitFor(() => expect(lastPage.textObject.some((item: any) => item.content === 'newer-B')).toBe(true));
    appStore.setMessages('discord-main', 'chat-1', [makeMessage('newest-C', '2026-01-03T00:00:00Z'), ...appStore.messagesFor('discord-main', 'chat-1')]);
    await waitFor(() => expect(lastPage.textObject.some((item: any) => item.content === 'newest-C')).toBe(true));
    await waitFor(() => expect(lastPage.textObject.some((item: any) => item.content?.startsWith('▶ '))).toBe(true));
  });

  it('says in the typebox when the computer is offline, and goes back once it is not', async () => {
    const shown = (text: string) => lastPage?.textObject?.some((item: any) => item.content?.includes(text))
      || bridge.textContainerUpgrade.mock.calls.some(([upgrade]: any[]) => upgrade.content?.includes(text));
    appStore.restore({ name: 'conversation', accountID: 'discord-main', chatID: 'chat-1' });
    const { rerender } = render(<GlassesUI beeperConfig={null} connection={{ phase: 'ready', offline: 'Computer offline' }} />);
    resolveBridge(bridge);
    await waitFor(() => expect(shown('Computer offline')).toBe(true));
    bridge.textContainerUpgrade.mockClear();
    rerender(<GlassesUI beeperConfig={null} connection={{ phase: 'ready' }} />);
    await waitFor(() => expect(shown('Tap to start recording')).toBe(true));
  });

  it('loads the previous cursor page when reaching the oldest loaded message', async () => {
    const makeMessage = (id: string, timestamp: string) => ({ id, chatID: 'chat-1', accountID: 'discord-main', senderID: 's', senderName: 'Maya', timestamp, sortKey: timestamp, type: 'TEXT' as const, text: id, isSender: false });
    const older = makeMessage('older-C', '2026-01-01T00:00:00Z');
    const listMessages = vi.spyOn(BeeperClient.prototype, 'listMessages').mockResolvedValue({ messages: [older], hasMore: false });
    appStore.restore({ name: 'conversation', accountID: 'discord-main', chatID: 'chat-1' });
    appStore.setMessages('discord-main', 'chat-1', [makeMessage('newer-B', '2026-01-02T00:00:00Z'), makeMessage('older-A', '2026-01-01T12:00:00Z')], { cursor: 'page-cursor', hasMore: true });
    render(<GlassesUI beeperConfig={{ baseUrl: 'https://beeper.example.test', token: 'token' }} />);
    resolveBridge(bridge);
    await new Promise(resolve => setTimeout(resolve, 100));
    eventHandler({ textEvent: { eventType: 1 } });
    await new Promise(resolve => setTimeout(resolve, 20));
    eventHandler({ textEvent: { eventType: 1 } });
    await waitFor(() => expect(listMessages).toHaveBeenCalledWith('chat-1', { accountID: 'discord-main', cursor: 'page-cursor', direction: 'before' }));
    await waitFor(() => expect(appStore.messagesFor('discord-main', 'chat-1').some(message => message.id === 'older-C')).toBe(true));
  });

  it('rebuilds when navigation changes after the bridge is ready', async () => {
    render(<GlassesUI beeperConfig={null} accounts={[{ accountID: 'discord-main', network: 'Discord', user: { id: 'self' } }]} />);
    resolveBridge(bridge);
    await waitFor(() => expect(createCalls).toBe(1));
    appStore.navigate({ type: 'selectAccount', accountID: 'discord-main' });
    await waitFor(() => expect(rebuildCalls).toBeGreaterThan(0));
  });

  it('sends the read receipt only when View message is chosen, never while browsing', async () => {
    const markRead = vi.spyOn(BeeperClient.prototype, 'markRead').mockResolvedValue(undefined);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 404 })));
    const chat = { id: 'c', accountID: 'a', title: 'Maya', type: 'single' as const, participants: { items: [], hasMore: false, total: 0 }, lastActivity: '', unreadCount: 1, isArchived: false, isMuted: false, isPinned: false };
    const messages = ['m1', 'm2'].map((id, index) => ({ id, chatID: 'c', accountID: 'a', senderID: 's', senderName: 'Maya', timestamp: `2026-01-0${index + 1}T00:00:00Z`, sortKey: String(index), type: 'TEXT' as const, text: id, isSender: false }));
    appStore.setChats('a', false, [chat]);
    appStore.setMessages('a', 'c', messages);
    appStore.restore({ name: 'conversation', accountID: 'a', chatID: 'c' });
    render(<GlassesUI beeperConfig={{ baseUrl: 'https://beeper.test', token: 't' }} accounts={[{ accountID: 'a', network: 'WhatsApp', user: { id: 'self' } }]} />);
    resolveBridge(bridge);
    await waitFor(() => expect(createCalls).toBe(1));
    eventHandler({ textEvent: { eventType: 1 } });
    eventHandler({ textEvent: { eventType: 2 } });
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(markRead).not.toHaveBeenCalled();
    eventHandler({ menuItemClickEvent: { itemID: MENU_VIEW_MESSAGE } });
    await waitFor(() => expect(markRead).toHaveBeenCalledWith('c', 'm2'));
    vi.unstubAllGlobals();
  });
});
