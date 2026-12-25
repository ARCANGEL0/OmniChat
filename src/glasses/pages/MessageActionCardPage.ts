import { MenuContainerProperty, MenuItemProperty, TextContainerProperty } from '@evenrealities/even_hub_sdk';
import type { BeeperChat, BeeperMessage } from '../../services/beeperClient';
import { glassContent } from '../glassText';
import { MENU_CANCEL, MENU_REPLY, MENU_VIEW_MESSAGE } from '../menus';
import { pageCount, type PageContract } from '../pageContract';

export type MessageCardAction = 'viewMessage' | 'reply' | 'cancel';
const ACTIONS: MessageCardAction[] = ['viewMessage', 'reply', 'cancel'];

export function messageActionAt(_message: BeeperMessage, index: number): MessageCardAction {
  return ACTIONS[Math.max(0, Math.min(index, ACTIONS.length - 1))];
}

export function buildMessageActionCardPage(chat: BeeperChat, _message: BeeperMessage, cursor = 0, now = ''): PageContract {
  const labels = ['View message', 'Reply', 'Cancel'];
  const selected = Math.max(0, Math.min(cursor, labels.length - 1));
  const content = labels.map((label, index) => `${index === selected ? '▶' : ' '} ${label}`).join('\n');
  const menuObject = new MenuContainerProperty({ menuItems: [
    new MenuItemProperty({ itemName: 'View message', itemID: MENU_VIEW_MESSAGE }),
    new MenuItemProperty({ itemName: 'Reply', itemID: MENU_REPLY }),
    new MenuItemProperty({ itemName: 'Cancel', itemID: MENU_CANCEL }),
  ] });
  const page = {
    textObject: [
      new TextContainerProperty({ containerID: 1, containerName: 'card-head', xPosition: 8, yPosition: 4, width: 420, height: 38, content: glassContent(chat.title), textColor: 4, borderWidth: 0, borderColor: 0, zOrderIndex: 1 }),
      new TextContainerProperty({ containerID: 2, containerName: 'clock', xPosition: 470, yPosition: 4, width: 104, height: 38, content: now || ' ', textColor: 3, borderWidth: 0, borderColor: 0, zOrderIndex: 2 }),
      new TextContainerProperty({
        containerID: 3, containerName: 'message-card', xPosition: 80, yPosition: 64, width: 416, height: 160,
        borderWidth: 1, borderColor: 8, borderRadius: 8, paddingLength: 10,
        content: glassContent(content), isEventCapture: 1, textColor: 4, zOrderIndex: 3,
      }),
    ],
    listObject: [],
    menuObject,
  };
  return { ...page, containerTotalNum: pageCount(page) };
}
