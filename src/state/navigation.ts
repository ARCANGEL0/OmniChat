export type Route =
  | { name: 'networks' }
  | { name: 'chats'; accountID: string; archived: boolean }
  | { name: 'conversation'; accountID: string; chatID: string };

export type NavigationAction =
  | { type: 'changeApp' }
  | { type: 'selectAccount'; accountID: string }
  | { type: 'showArchived'; archived: boolean }
  | { type: 'openChat'; chatID: string }
  | { type: 'back'; archived?: boolean };

export function reduceNavigation(route: Route, action: NavigationAction): Route {
  switch (action.type) {
    case 'changeApp':
      return { name: 'networks' };
    case 'selectAccount':
      return { name: 'chats', accountID: action.accountID, archived: false };
    case 'showArchived':
      return route.name === 'networks'
        ? route
        : { name: 'chats', accountID: route.accountID, archived: action.archived };
    case 'openChat':
      return route.name === 'chats'
        ? { name: 'conversation', accountID: route.accountID, chatID: action.chatID }
        : route;
    case 'back':
      if (route.name === 'conversation') {
        return { name: 'chats', accountID: route.accountID, archived: action.archived === true };
      }
      return { name: 'networks' };
  }
}

export function restoreRoute(value: unknown, validAccountIDs: ReadonlySet<string>): Route {
  if (!value || typeof value !== 'object') return { name: 'networks' };
  const route = value as { name?: unknown; accountID?: unknown; archived?: unknown; chatID?: unknown };
  if (route.name === 'networks') return { name: 'networks' };
  if (typeof route.accountID !== 'string' || !validAccountIDs.has(route.accountID)) {
    return { name: 'networks' };
  }
  if (route.name === 'chats') {
    return { name: 'chats', accountID: route.accountID, archived: route.archived === true };
  }
  if (route.name === 'conversation' && typeof route.chatID === 'string' && route.chatID) {
    return { name: 'conversation', accountID: route.accountID, chatID: route.chatID };
  }
  return { name: 'networks' };
}
