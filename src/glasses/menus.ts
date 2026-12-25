import { MenuContainerProperty, MenuItemProperty } from '@evenrealities/even_hub_sdk';
import type { Route } from '../state/navigation';

export const MENU_REFRESH = 1;
export const MENU_CHANGE_APP = 100;
export const MENU_TOGGLE_ARCHIVE = 101;
export const MENU_ARCHIVE = 102;
export const MENU_REPLY = 103;
export const MENU_CLOSE_FOCUS = 104;
export const MENU_VIEW_IMAGE = 105;
export const MENU_VIEW_MESSAGE = 106;
export const MENU_SEND_AUDIO = 200;
export const MENU_TRANSCRIBE = 201;
export const MENU_CANCEL = 202;
export const MENU_SEND_TEXT = 203;
export const MENU_RECORD_AGAIN = 204;
export const MENU_REWRITE = 205;

const item = (itemName: string, itemID: number) => new MenuItemProperty({ itemName, itemID });

export function menuForFocusedMessage(): MenuContainerProperty {
  return new MenuContainerProperty({ menuItems: [
    item('Reply', MENU_REPLY),
    item('Close', MENU_CLOSE_FOCUS),
    item('Change app', MENU_CHANGE_APP),
  ] });
}

export function menuFor(route: Route, state: { archived?: boolean } = {}): MenuContainerProperty {
  if (route.name === 'networks') return new MenuContainerProperty({ menuItems: [item('Refresh', MENU_REFRESH)] });
  if (route.name === 'chats') return new MenuContainerProperty({ menuItems: [
    item('Change app', MENU_CHANGE_APP),
    item(route.archived ? 'Show active' : 'Show archived', MENU_TOGGLE_ARCHIVE),
  ] });
  return new MenuContainerProperty({ menuItems: [
    item('View message', MENU_VIEW_MESSAGE),
    item('Reply', MENU_REPLY),
    item('Change app', MENU_CHANGE_APP),
    item(state.archived ? 'Unarchive' : 'Archive', MENU_ARCHIVE),
  ] });
}
