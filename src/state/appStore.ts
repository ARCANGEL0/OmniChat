import { formatMessageText, type BeeperChat, type BeeperMessage } from '../services/beeperClient';
import { reduceNavigation, type NavigationAction, type Route } from './navigation';

export interface ArchiveStatus {
  status: 'pending' | 'confirmed' | 'failed';
  archived: boolean;
  error?: string;
}
export interface ArchiveClient {
  setChatArchived(chatID: string, archived: boolean): Promise<void>;
}
export interface ReplyTarget {
  messageID: string;
  senderName: string;
  text: string;
}

export interface AppState {
  route: Route;
  chats: Record<string, BeeperChat[]>;
  messages: Record<string, BeeperMessage[]>;
  requests: Record<string, number>;
  archive: Record<string, ArchiveStatus>;
  drafts: Record<string, string>;
  replyTargets: Record<string, ReplyTarget>;
  history: Record<string, { cursor?: string; hasMore: boolean }>;
  loads: Record<string, LoadState>;
}

export type LoadState = 'loading' | 'ready' | 'error';

const initialState = (): AppState => ({ route: { name: 'networks' }, chats: {}, messages: {}, requests: {}, archive: {}, drafts: {}, replyTargets: {}, history: {}, loads: {} });
const chatKey = (accountID: string, archived: boolean) => JSON.stringify([accountID, archived]);
const messageKey = (accountID: string, chatID: string) => JSON.stringify([accountID, chatID]);
const recentFirst = (a: BeeperChat, b: BeeperChat) => String(b.lastActivity ?? '').localeCompare(String(a.lastActivity ?? ''));

function mergeChronological(...groups: BeeperMessage[][]): BeeperMessage[] {
  const byID = new Map<string, BeeperMessage>();
  for (const message of groups.flat()) {
    if (message.type !== 'REACTION' && !message.isDeleted && !message.isHidden) byID.set(message.id, message);
  }
  return [...byID.values()].sort((a, b) => String(a.timestamp ?? '').localeCompare(String(b.timestamp ?? '')) || String(a.sortKey ?? '').localeCompare(String(b.sortKey ?? '')));
}

export class AppStore {
  private state: AppState = initialState();
  private listeners = new Set<(state: AppState) => void>();
  private archiveClient?: ArchiveClient;
  private archiveIntents = new Map<string, boolean>();
  private pendingArchives = new Map<string, Promise<void>>();
  private lifecycle = 0;

  getState = (): AppState => this.state;

  subscribe = (listener: (state: AppState) => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private emit(): void {
    for (const listener of this.listeners) listener(this.state);
  }

  navigate(action: NavigationAction): Route {
    const route = reduceNavigation(this.state.route, action);
    this.state = { ...this.state, route };
    this.emit();
    return route;
  }

  restore(route: Route): void {
    this.state = { ...this.state, route };
    this.emit();
  }

  setChats(accountID: string, archived: boolean, chats: BeeperChat[]): void {
    const incomingIDs = new Set(chats.map(chat => chat.id));
    let current = this.chatsFor(accountID, archived).filter(chat => !incomingIDs.has(chat.id));
    let other = this.chatsFor(accountID, !archived).filter(chat => !incomingIDs.has(chat.id));
    for (const chat of chats) {
      const desired = this.archiveIntents.get(messageKey(accountID, chat.id)) ?? chat.isArchived;
      const normalized = { ...chat, isArchived: desired };
      if (desired === archived) current.push(normalized);
      else other.push(normalized);
    }
    const pending = [...current, ...other].filter(chat => this.archiveIntents.has(messageKey(accountID, chat.id)));
    for (const chat of pending) {
      const desired = this.archiveIntents.get(messageKey(accountID, chat.id))!;
      const remove = (items: BeeperChat[]) => items.filter(item => item.id !== chat.id);
      const normalized = { ...chat, isArchived: desired };
      if (desired === archived) {
        other = other.filter(item => item.id !== chat.id);
        current = remove(current);
        current.push(normalized);
      } else {
        current = remove(current);
        other = other.filter(item => item.id !== chat.id);
        other.push(normalized);
      }
    }
    current.sort(recentFirst);
    other.sort(recentFirst);
    this.state = {
      ...this.state,
      chats: {
        ...this.state.chats,
        [chatKey(accountID, archived)]: current,
        [chatKey(accountID, !archived)]: other,
      },
    };
    this.emit();
  }

  chatsFor(accountID: string, archived: boolean): BeeperChat[] {
    return this.state.chats[chatKey(accountID, archived)] ?? [];
  }

  upsertChat(chat: BeeperChat): void {
    const key = messageKey(chat.accountID, chat.id);
    const archived = this.archiveIntents.get(key) ?? chat.isArchived;
    const normalized = { ...chat, isArchived: archived };
    const active = this.chatsFor(chat.accountID, false).filter(item => item.id !== chat.id);
    const archive = this.chatsFor(chat.accountID, true).filter(item => item.id !== chat.id);
    if (archived) archive.push(normalized); else active.push(normalized);
    active.sort(recentFirst);
    archive.sort(recentFirst);
    this.state = {
      ...this.state,
      chats: {
        ...this.state.chats,
        [chatKey(chat.accountID, false)]: active,
        [chatKey(chat.accountID, true)]: archive,
      },
    };
    this.emit();
  }

  setMessages(accountID: string, chatID: string, messages: BeeperMessage[], page: { cursor?: string; hasMore?: boolean } = {}): void {
    const key = messageKey(accountID, chatID);
    const chronological = mergeChronological(this.messagesFor(accountID, chatID), messages);
    const history = this.state.history[key] ?? { cursor: page.cursor, hasMore: page.hasMore ?? true };
    this.state = {
      ...this.state,
      messages: { ...this.state.messages, [key]: chronological },
      history: { ...this.state.history, [key]: history },
    };
    this.emit();
  }

  prependMessages(accountID: string, chatID: string, messages: BeeperMessage[], page: { cursor?: string; hasMore?: boolean }): void {
    const key = messageKey(accountID, chatID);
    this.state = {
      ...this.state,
      messages: { ...this.state.messages, [key]: mergeChronological(this.messagesFor(accountID, chatID), messages) },
      history: { ...this.state.history, [key]: { cursor: page.cursor, hasMore: page.hasMore ?? false } },
    };
    this.emit();
  }

  historyFor(accountID: string, chatID: string): { cursor?: string; hasMore: boolean } {
    return this.state.history[messageKey(accountID, chatID)] ?? { hasMore: true };
  }

  messagesFor(accountID: string, chatID: string): BeeperMessage[] {
    return this.state.messages[messageKey(accountID, chatID)] ?? [];
  }

  setDraft(accountID: string, chatID: string, draft: string): void {
    this.state = { ...this.state, drafts: { ...this.state.drafts, [messageKey(accountID, chatID)]: draft } };
    this.emit();
  }

  draftFor(accountID: string, chatID: string): string {
    return this.state.drafts[messageKey(accountID, chatID)] ?? '';
  }

  setReplyTarget(accountID: string, chatID: string, message: BeeperMessage): void {
    const target: ReplyTarget = {
      messageID: message.id,
      senderName: message.senderName || message.senderID || 'Unknown sender',
      text: formatMessageText(message),
    };
    this.state = { ...this.state, replyTargets: { ...this.state.replyTargets, [messageKey(accountID, chatID)]: target } };
    this.emit();
  }

  replyTargetFor(accountID: string, chatID: string): ReplyTarget | undefined {
    return this.state.replyTargets[messageKey(accountID, chatID)];
  }

  clearReplyTarget(accountID: string, chatID: string): void {
    const replyTargets = { ...this.state.replyTargets };
    delete replyTargets[messageKey(accountID, chatID)];
    this.state = { ...this.state, replyTargets };
    this.emit();
  }

  beginRequest(scope: string): number {
    const generation = (this.state.requests[scope] ?? 0) + 1;
    const previous = this.state.loads[scope];
    // A refresh of loaded data stays "ready": no spinner on every poll.
    const loads = previous === 'ready' || previous === 'loading' ? this.state.loads : { ...this.state.loads, [scope]: 'loading' as const };
    this.state = { ...this.state, requests: { ...this.state.requests, [scope]: generation }, loads };
    if (previous !== loads[scope]) this.emit();
    return generation;
  }

  /** Record how the latest request for a scope ended; stale generations are ignored. */
  finishRequest(scope: string, generation: number, ok: boolean): void {
    if (!this.isLatestRequest(scope, generation)) return;
    const next: LoadState = ok ? 'ready' : this.state.loads[scope] === 'ready' ? 'ready' : 'error';
    if (this.state.loads[scope] === next) return;
    this.state = { ...this.state, loads: { ...this.state.loads, [scope]: next } };
    this.emit();
  }

  /** Undefined until a request for the scope has started. */
  loadStateFor(scope: string): LoadState | undefined {
    return this.state.loads[scope];
  }

  isLatestRequest(scope: string, generation: number): boolean {
    return this.state.requests[scope] === generation;
  }

  reset(): void {
    this.lifecycle += 1;
    this.state = initialState();
    this.archiveIntents.clear();
    this.pendingArchives.clear();
    this.archiveClient = undefined;
    this.emit();
  }

  setArchiveClient(client: ArchiveClient): void {
    this.archiveClient = client;
  }

  archiveStatus(accountID: string, chatID: string): ArchiveStatus | undefined {
    return this.state.archive[messageKey(accountID, chatID)];
  }

  setArchiveState(accountID: string, chatID: string, archived: boolean): Promise<void> {
    const key = messageKey(accountID, chatID);
    const existingMutation = this.pendingArchives.get(key);
    if (existingMutation) return existingMutation;
    if (!this.archiveClient) return Promise.reject(new Error('Beeper is not connected'));

    const original = [...this.chatsFor(accountID, false), ...this.chatsFor(accountID, true)]
      .find(chat => chat.id === chatID);
    if (!original) return Promise.reject(new Error('Chat is not available in this account workspace'));

    this.archiveIntents.set(key, archived);
    this.state = { ...this.state, archive: { ...this.state.archive, [key]: { status: 'pending', archived } } };
    this.upsertChat({ ...original, isArchived: archived });

    const lifecycle = this.lifecycle;
    const mutation = this.archiveClient.setChatArchived(chatID, archived)
      .then(() => {
        if (lifecycle !== this.lifecycle) return;
        this.archiveIntents.delete(key);
        this.upsertChat({ ...original, isArchived: archived });
        this.state = { ...this.state, archive: { ...this.state.archive, [key]: { status: 'confirmed', archived } } };
        this.emit();
      })
      .catch((error: unknown) => {
        if (lifecycle !== this.lifecycle) return;
        this.archiveIntents.delete(key);
        this.upsertChat(original);
        this.state = {
          ...this.state,
          archive: {
            ...this.state.archive,
            [key]: { status: 'failed', archived, error: error instanceof Error ? error.message : 'Archive failed' },
          },
        };
        this.emit();
        throw error;
      })
      .finally(() => this.pendingArchives.delete(key));
    this.pendingArchives.set(key, mutation);
    return mutation;
  }
}

export const appStore = new AppStore();
