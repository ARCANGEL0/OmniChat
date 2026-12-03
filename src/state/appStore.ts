import type { BeeperChat, BeeperMessage } from '../services/beeperClient';
import { reduceNavigation, type NavigationAction, type Route } from './navigation';

export interface AppState {
  route: Route;
  chats: Record<string, BeeperChat[]>;
  messages: Record<string, BeeperMessage[]>;
  requests: Record<string, number>;
}

const initialState = (): AppState => ({ route: { name: 'networks' }, chats: {}, messages: {}, requests: {} });
const chatKey = (accountID: string, archived: boolean) => JSON.stringify([accountID, archived]);
const messageKey = (accountID: string, chatID: string) => JSON.stringify([accountID, chatID]);

export class AppStore {
  private state: AppState = initialState();
  private listeners = new Set<(state: AppState) => void>();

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
}

export const appStore = new AppStore();
