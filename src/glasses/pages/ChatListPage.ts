import { ListContainerProperty, ListItemContainerProperty, TextContainerProperty } from '@evenrealities/even_hub_sdk';
import type { BeeperAccount, BeeperChat } from '../../services/beeperClient';
import { glassContent, glassLabel } from '../glassText';
import { menuFor } from '../menus';
import { pageCount, type PageContract } from '../pageContract';

export function buildChatListPage(account: BeeperAccount, chats: BeeperChat[], archived: boolean): PageContract {
  const visible = chats.filter(chat => chat.accountID === account.accountID && chat.isArchived === archived).slice(0, 20);
  const labels = visible.length
    ? visible.map(chat => chatLabel(chat))
    : [archived ? 'No archived chats' : 'No active chats'];
  const accountLabel = account.network || account.bridge?.type || 'Connected account';
  const page = {
    textObject: [new TextContainerProperty({
      containerID: 1, containerName: 'chat-head', xPosition: 8, yPosition: 4, width: 560, height: 42,
      content: glassContent(`${accountLabel}\n${archived ? 'Archived chats' : account.user.fullName || 'Active chats'}`), textColor: 4, zOrderIndex: 1,
    })],
    listObject: [new ListContainerProperty({
      containerID: 2, containerName: 'chat-list', xPosition: 0, yPosition: 48, width: 576, height: 240,
      isEventCapture: 1, zOrderIndex: 2,
      itemContainer: new ListItemContainerProperty({ itemCount: labels.length, itemWidth: 0, isItemSelectBorderEn: 1, itemName: labels }),
    })],
    menuObject: menuFor({ name: 'chats', accountID: account.accountID, archived }),
  };
  return { ...page, containerTotalNum: pageCount(page) };
}

/** List label for a chat; unread count is kept visible even when the title is truncated. */
export function chatLabel(chat: BeeperChat): string {
  const unread = chat.unreadCount ? ` [${chat.unreadCount}]` : '';
  return `${glassLabel(chat.title, 'Chat').slice(0, 64 - unread.length)}${unread}`;
}
