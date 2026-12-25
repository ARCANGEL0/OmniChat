import { OsEventTypeList } from '@evenrealities/even_hub_sdk';
import type { Route } from '../state/navigation';
import { MENU_ARCHIVE, MENU_CHANGE_APP, MENU_CLOSE_FOCUS, MENU_REPLY, MENU_TOGGLE_ARCHIVE, MENU_VIEW_IMAGE, MENU_VIEW_MESSAGE } from './menus';

export { MENU_ARCHIVE, MENU_CHANGE_APP, MENU_TOGGLE_ARCHIVE } from './menus';

export interface GlassesInput {
  kind: 'list' | 'text' | 'menu' | 'system';
  eventType?: OsEventTypeList;
  index?: number;
  itemID?: number;
  archived?: boolean;
}
export type NavigationIntent =
  | { type: 'selectAccount'; index: number }
  | { type: 'openChat'; index: number }
  | { type: 'changeApp' }
  | { type: 'showArchived'; archived: boolean }
  | { type: 'archive'; archived: boolean }
  | { type: 'back' }
  | { type: 'exit'; mode: 1 }
  | { type: 'toggleRecording' }
  | { type: 'toggleFocus' }
  | { type: 'closeFocus' }
  | { type: 'reply' }
  | { type: 'viewMessage' }
  | { type: 'scroll'; direction: 'up' | 'down' };

const click = (eventType?: OsEventTypeList) => eventType === OsEventTypeList.CLICK_EVENT || eventType === undefined;

export function reduceGlassesEvent(input: GlassesInput, route: Route): NavigationIntent | undefined {
  if (input.kind === 'menu') {
    if (input.itemID === MENU_CHANGE_APP) return { type: 'changeApp' };
    if (input.itemID === MENU_TOGGLE_ARCHIVE && route.name === 'chats') return { type: 'showArchived', archived: !route.archived };
    if ((input.itemID === MENU_VIEW_MESSAGE || input.itemID === MENU_VIEW_IMAGE) && route.name === 'conversation') return { type: 'viewMessage' };
    if (input.itemID === MENU_REPLY && route.name === 'conversation') return { type: 'reply' };
    if (input.itemID === MENU_CLOSE_FOCUS && route.name === 'conversation') return { type: 'closeFocus' };
    if (input.itemID === MENU_ARCHIVE && route.name === 'conversation') return { type: 'archive', archived: !input.archived };
    return undefined;
  }
  if (input.kind === 'list' && click(input.eventType)) {
    if (route.name === 'networks') return { type: 'selectAccount', index: input.index ?? 0 };
    if (route.name === 'chats') return { type: 'openChat', index: input.index ?? 0 };
  }
  if (input.eventType === OsEventTypeList.LONG_PRESS_EVENT && route.name === 'conversation') return { type: 'toggleFocus' };
  if (input.eventType === OsEventTypeList.LONG_PRESS_RELEASE_EVENT) return undefined;
  if (input.eventType === OsEventTypeList.DOUBLE_CLICK_EVENT) {
    return route.name === 'networks' ? { type: 'exit', mode: 1 } : { type: 'back' };
  }
  if (input.eventType === OsEventTypeList.SCROLL_TOP_EVENT) return { type: 'scroll', direction: 'up' };
  if (input.eventType === OsEventTypeList.SCROLL_BOTTOM_EVENT) return { type: 'scroll', direction: 'down' };
  if ((input.kind === 'text' || input.kind === 'system') && click(input.eventType)) {
    // Lists are drawn as text with a cursor: a tap selects the item at the cursor.
    if (route.name === 'networks') return { type: 'selectAccount', index: input.index ?? 0 };
    if (route.name === 'chats') return { type: 'openChat', index: input.index ?? 0 };
    if (route.name === 'conversation') return { type: 'toggleRecording' };
  }
  return undefined;
}
