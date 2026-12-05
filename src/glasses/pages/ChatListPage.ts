import type { BeeperAccount, BeeperChat } from '../../services/beeperClient';
import { glassLabel } from '../glassText';
import { menuFor } from '../menus';
import type { PageContract } from '../pageContract';
import { buildTextListPage } from '../textList';

/** Chats shown for an account/archive filter, in display order. */
export function visibleChats(account: BeeperAccount, chats: BeeperChat[], archived: boolean): BeeperChat[] {
  return chats.filter(chat => chat.accountID === account.accountID && chat.isArchived === archived);
}

/** List label for a chat; unread count is kept visible even when the title is truncated. */
export function chatLabel(chat: BeeperChat): string {
  const unread = chat.unreadCount ? ` [${chat.unreadCount}]` : '';
  return `${glassLabel(chat.title, 'Chat', 64 - unread.length)}${unread}`;
}

export function buildChatListPage(account: BeeperAccount, chats: BeeperChat[], archived: boolean, cursor = 0): PageContract {
  const accountLabel = account.network || account.bridge?.type || 'Connected account';
  return buildTextListPage({
    name: 'chat', title: accountLabel,
    subtitle: archived ? 'Archived chats' : account.user.fullName || 'Active chats',
    labels: visibleChats(account, chats, archived).map(chatLabel), cursor,
    emptyLabel: archived ? 'No archived chats' : 'No active chats',
    menu: menuFor({ name: 'chats', accountID: account.accountID, archived }),
  });
}
