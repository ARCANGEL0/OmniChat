import { describe, expect, it } from 'vitest';
import { reduceGlassesEvent, MENU_CHANGE_APP, MENU_TOGGLE_ARCHIVE, MENU_ARCHIVE } from '../src/glasses/events';
import { OsEventTypeList } from '@evenrealities/even_hub_sdk';

const chatsRoute = { name: 'chats', accountID: 'wa-main', archived: false } as const;
const conversationRoute = { name: 'conversation', accountID: 'wa-main', chatID: 'chat-1' } as const;

describe('glasses event navigation', () => {
  it('selects the first native item when the host omits index and label', () => {
    expect(reduceGlassesEvent({ kind: 'list' }, { name: 'networks' }))
      .toEqual({ type: 'selectAccount', index: 0 });
  });

  it('selects accounts and chats by native list index', () => {
    expect(reduceGlassesEvent({ kind: 'list', eventType: OsEventTypeList.CLICK_EVENT, index: 1 }, { name: 'networks' }))
      .toEqual({ type: 'selectAccount', index: 1 });
    expect(reduceGlassesEvent({ kind: 'list', eventType: OsEventTypeList.CLICK_EVENT, index: 2 }, chatsRoute))
      .toEqual({ type: 'openChat', index: 2 });
  });

  it('maps native menu actions to Change app and archive filters', () => {
    expect(reduceGlassesEvent({ kind: 'menu', itemID: MENU_CHANGE_APP }, conversationRoute)).toEqual({ type: 'changeApp' });
    expect(reduceGlassesEvent({ kind: 'menu', itemID: MENU_TOGGLE_ARCHIVE }, chatsRoute)).toEqual({ type: 'showArchived', archived: true });
    expect(reduceGlassesEvent({ kind: 'menu', itemID: MENU_TOGGLE_ARCHIVE }, { ...chatsRoute, archived: true })).toEqual({ type: 'showArchived', archived: false });
  });

  it('archives or unarchives the current conversation', () => {
    expect(reduceGlassesEvent({ kind: 'menu', itemID: MENU_ARCHIVE }, conversationRoute)).toEqual({ type: 'archive', archived: true });
    expect(reduceGlassesEvent({ kind: 'menu', itemID: MENU_ARCHIVE, archived: true }, conversationRoute)).toEqual({ type: 'archive', archived: false });
  });

  it('uses root exit confirmation and inner back navigation', () => {
    expect(reduceGlassesEvent({ kind: 'text', eventType: OsEventTypeList.DOUBLE_CLICK_EVENT }, { name: 'networks' })).toEqual({ type: 'exit', mode: 1 });
    expect(reduceGlassesEvent({ kind: 'text', eventType: OsEventTypeList.DOUBLE_CLICK_EVENT }, conversationRoute)).toEqual({ type: 'back' });
  });

  it('accepts system-level conversation taps from the simulator', () => {
    expect(reduceGlassesEvent({ kind: 'system', eventType: OsEventTypeList.CLICK_EVENT }, conversationRoute))
      .toEqual({ type: 'toggleRecording' });
  });

  it('toggles recording from a conversation tap and reports scroll direction', () => {
    expect(reduceGlassesEvent({ kind: 'text', eventType: OsEventTypeList.CLICK_EVENT }, conversationRoute)).toEqual({ type: 'toggleRecording' });
    expect(reduceGlassesEvent({ kind: 'text', eventType: OsEventTypeList.SCROLL_TOP_EVENT }, conversationRoute)).toEqual({ type: 'scroll', direction: 'up' });
  });
});
