import type { BeeperAccount, BeeperChat } from '../../services/beeperClient';
import { glassLabel } from '../glassText';
import { menuFor } from '../menus';
import type { GlassesRenderPlan, PageContract } from '../pageContract';
import { buildTextListRenderPlan } from '../textList';

/** Chats shown for an account/archive filter, in display order. */
export function visibleChats(account: BeeperAccount, chats: BeeperChat[], archived: boolean): BeeperChat[] {
  return chats.filter(chat => chat.accountID === account.accountID && chat.isArchived === archived);
}

/** Native list label for a chat; unread count remains visible after truncation. */
export function chatLabel(chat: BeeperChat): string {
  const unread = chat.unreadCount ? ` [${chat.unreadCount}]` : '';
  return `${glassLabel(chat.title, 'Chat', 64 - unread.length)}${unread}`;
}

export const chatOriginalLabel = (chat: BeeperChat): string =>
  `${chat.title || 'Chat'}${chat.unreadCount ? ` [${chat.unreadCount}]` : ''}`;

export function buildChatListRenderPlan(account: BeeperAccount, chats: BeeperChat[], archived: boolean, cursor = 0, beeperConfig?: { baseUrl: string; token: string } | null, now?: string): GlassesRenderPlan {
  const accountLabel = account.network || account.bridge?.type || 'Connected account';
  const visible = visibleChats(account, chats, archived);
  return buildTextListRenderPlan({
    name: 'chat', title: accountLabel,
    subtitle: archived ? 'Archived chats' : account.user.fullName || 'Active chats',
    labels: visible.map(chatOriginalLabel), cursor,
    visualChats: visible,
    beeperConfig,
    now,
    account,
    emptyLabel: archived ? 'No archived chats' : 'No active chats',
    menu: menuFor({ name: 'chats', accountID: account.accountID, archived }),
  });
}

export function buildChatListPage(account: BeeperAccount, chats: BeeperChat[], archived: boolean, cursor = 0): PageContract {
  return buildChatListRenderPlan(account, chats, archived, cursor).page;
}
