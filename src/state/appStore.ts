import type { BeeperChat, BeeperMessage } from '../services/beeperClient';
import { reduceNavigation, type NavigationAction, type Route } from './navigation';

export interface ArchiveStatus {
  status: 'pending' | 'confirmed' | 'failed';
  archived: boolean;
  error?: string;
}
export interface ArchiveClient {
  setChatArchived(chatID: string, archived: boolean): Promise<void>;
}
export interface AppState {
  route: Route;
  chats: Record<string, BeeperChat[]>;
  messages: Record<string, BeeperMessage[]>;
  requests: Record<string, number>;
  archive: Record<string, ArchiveStatus>;
}

const initialState = (): AppState => ({ route: { name: 'networks' }, chats: {}, messages: {}, requests: {}, archive: {} });
const chatKey = (accountID: string, archived: boolean) => JSON.stringify([accountID, archived]);
const messageKey = (accountID: string, chatID: string) => JSON.stringify([accountID, chatID]);
const recentFirst = (a: BeeperChat, b: BeeperChat) => b.lastActivity.localeCompare(a.lastActivity);

export class AppStore {
  private state: AppState = initialState();
  private listeners = new Set<(state: AppState) => void>();
  private archiveClient?: ArchiveClient;
  private archiveIntents = new Map<string, boolean>();
  private pendingArchives = new Map<string, Promise<void>>();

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
    this.state = { ...this.state, chats: { ...this.state.chats, [chatKey(accountID, archived)]: [...chats] } };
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

  setMessages(accountID: string, chatID: string, messages: BeeperMessage[]): void {
    this.state = { ...this.state, messages: { ...this.state.messages, [messageKey(accountID, chatID)]: [...messages] } };
    this.emit();
  }

  messagesFor(accountID: string, chatID: string): BeeperMessage[] {
    return this.state.messages[messageKey(accountID, chatID)] ?? [];
  }

  beginRequest(scope: string): number {
    const generation = (this.state.requests[scope] ?? 0) + 1;
    this.state = { ...this.state, requests: { ...this.state.requests, [scope]: generation } };
    return generation;
  }

  isLatestRequest(scope: string, generation: number): boolean {
    return this.state.requests[scope] === generation;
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

    const mutation = this.archiveClient.setChatArchived(chatID, archived)
      .then(() => {
        this.archiveIntents.delete(key);
        this.state = { ...this.state, archive: { ...this.state.archive, [key]: { status: 'confirmed', archived } } };
        this.emit();
      })
      .catch((error: unknown) => {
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
