import { BeeperApiError, errorForStatus } from './beeperErrors';
import type { BeeperLiveEvent, BeeperTransport } from './beeperTransport';

// Beeper Desktop serves its API spec at /v1/spec, if you need to check a field or endpoint.

export interface BeeperConfig {
  baseUrl: string;
  token: string;
  /** Per-request timeout; defaults to 20 seconds. */
  timeoutMs?: number;
  /** Set when Beeper is reached through the relay or the demo instead of directly. */
  transport?: BeeperTransport;
}

export interface BeeperUser {
  id: string;
  fullName?: string;
  username?: string;
  imgURL?: string;
  isSelf?: boolean;
  cannotMessage?: boolean;
}

export interface BeeperAccount {
  accountID: string;
  network?: string;
  status?: 'connected' | 'connecting' | 'backfilling' | 'connection_required' | 'reconnect_required' | 'attention_required' | 'disconnected' | 'disabled';
  statusText?: string;
  bridge?: { id: string; type: string; provider: 'cloud' | 'self-hosted' | 'local' | 'platform-sdk' };
  capabilities?: Record<string, unknown>;
  user: Omit<BeeperUser, 'imgURL'>;
}

export interface BeeperChat {
  id: string;
  localChatID?: string;
  accountID: string;
  type: 'single' | 'group';
  title: string;
  imgURL?: string;
  participants: { items: BeeperUser[]; hasMore: boolean; total: number };
  lastActivity?: string;
  unreadCount: number;
  lastReadMessageSortKey?: string;
  isPinned: boolean;
  isMuted: boolean;
  isArchived: boolean;
  draft?: { text: string; attachments?: Record<string, unknown> } | null;
  /** Last message, included by GET /v1/chats. */
  preview?: BeeperMessage;
}

/** A link or mention over the text from `from` to `to`. */
export interface BeeperTextEntity {
  from: number;
  to: number;
  link?: string;
  mentionedUser?: { id: string };
  children?: BeeperTextEntity[];
}

export interface BeeperMessage {
  id: string;
  chatID: string;
  accountID: string;
  sortKey: string;
  timestamp: string;
  senderID: string;
  senderName: string;
  isSender: boolean;
  type: 'TEXT' | 'NOTICE' | 'IMAGE' | 'VIDEO' | 'VOICE' | 'AUDIO' | 'FILE' | 'STICKER' | 'LOCATION' | 'REACTION';
  text?: string;
  textEntities?: BeeperTextEntity[];
  attachments?: BeeperAttachment[];
  reactions?: BeeperReaction[];
  linkedMessageID?: string;
  isUnread?: boolean;
  isDeleted?: boolean;
  isHidden?: boolean;
}

export interface BeeperAttachment {
  id: string;
  type: string;
  mimeType?: string;
  srcURL?: string;
  fileName?: string;
  fileSize?: number;
  // Callers fall back to these when srcURL or fileName is missing.
  url?: string;
  filename?: string;
  thumbnailUrl?: string;
  isGif?: boolean;
  isSticker?: boolean;
  isVoiceNote?: boolean;
  /** Seconds, for audio and video. */
  duration?: number;
  posterImg?: string;
  size?: { width?: number; height?: number };
  /** Not documented by Beeper; see isViewOnce() in domain/media.ts. */
  viewOnce?: boolean;
}

export interface BeeperReaction {
  id?: string;
  reactionKey?: string;
  participantID?: string;
  emoji?: boolean | string;
  users?: BeeperUser[];
}

export interface SendMessagePayload {
  text: string;
  replyToMessageID?: string;
  attachment?: { id?: string; url?: string; type?: string };
}

interface TextPayload {
  text: string;
  textEntities: BeeperTextEntity[];
}

/** A stretch of the text and what to show in its place. */
interface Span {
  from: number;
  to: number;
  label: string;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readEntity(value: unknown): BeeperTextEntity | null {
  if (!isObject(value) || typeof value.from !== 'number' || typeof value.to !== 'number') return null;
  const entity: BeeperTextEntity = { from: value.from, to: value.to };
  if (typeof value.link === 'string' && value.link.trim()) entity.link = value.link;
  const mention = value.mentionedUser;
  if (isObject(mention) && typeof mention.id === 'string') entity.mentionedUser = { id: mention.id };
  const children = readEntities(value.children);
  if (children.length) entity.children = children;
  return entity;
}

function readEntities(value: unknown): BeeperTextEntity[] {
  if (!Array.isArray(value)) return [];
  return value.map(readEntity).filter((entity): entity is BeeperTextEntity => entity !== null);
}

/** Some messages arrive with JSON in `text`, like {"text": "...", "textEntities": [...]}. */
function readTextPayload(text?: string): TextPayload | null {
  const trimmed = text?.trim();
  if (!trimmed?.startsWith('{') || !trimmed.endsWith('}')) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return null;
  }
  if (!isObject(parsed) || typeof parsed.text !== 'string') return null;
  return { text: parsed.text, textEntities: readEntities(parsed.textEntities) };
}

/** Entities sent on the message itself win over the ones inside a JSON payload. */
function pickEntities(message: BeeperMessage, payload: TextPayload | null): BeeperTextEntity[] {
  return message.textEntities?.length ? message.textEntities : payload?.textEntities ?? [];
}

function unwrapText(message: BeeperMessage): BeeperMessage {
  const payload = readTextPayload(message.text);
  if (!payload) return message;
  return { ...message, text: payload.text, textEntities: pickEntities(message, payload) };
}

/** Reaction texts start with who reacted, "Maya reacted 👍"; keep only the reaction. */
function withoutReactor(message: BeeperMessage, text: string): string {
  if (message.type !== 'REACTION' || !text) return text;
  // Longest first, so a sender ID like "Maya Lee" wins over the name "Maya".
  const names = [message.senderName, message.senderID]
    .filter(name => typeof name === 'string' && name.trim() !== '')
    .sort((a, b) => b.length - a.length);
  const reactor = names.find(name => text.startsWith(`${name} `));
  return reactor ? text.slice(reactor.length + 1) : text;
}

function messageText(message: BeeperMessage): { text: string; entities: BeeperTextEntity[] } {
  const payload = readTextPayload(message.text);
  const text = withoutReactor(message, payload?.text ?? message.text ?? '');
  return { text, entities: pickEntities(message, payload) };
}

/** Beeper's API has no page titles, so a link shows its own text, or else the URL without its scheme. */
function linkLabel(text: string, entity: BeeperTextEntity, link: string): string {
  const shown = text.slice(entity.from, entity.to).trim();
  if (shown && shown !== link) return shown;
  const bare = link.replace(/^https?:\/\//i, '').replace(/^www\./i, '');
  return bare.length > 100 ? `${bare.slice(0, 100)}…` : bare;
}

/** A mention only carries a user ID, so it shows as [User], except Beeper's {{sender}} placeholder. */
function mentionLabel(text: string, entity: BeeperTextEntity, message: BeeperMessage): string {
  if (text.slice(entity.from, entity.to) !== '{{sender}}') return '[User]';
  return message.senderName || message.senderID || '[User]';
}

function collectSpans(entities: BeeperTextEntity[], text: string, message: BeeperMessage, spans: Span[] = []): Span[] {
  for (const entity of entities) {
    if (entity.from == null || entity.to == null) continue;
    const { from, to } = entity;
    if (entity.link) spans.push({ from, to, label: linkLabel(text, entity, entity.link) });
    else if (entity.mentionedUser) spans.push({ from, to, label: mentionLabel(text, entity, message) });
    if (entity.children?.length) collectSpans(entity.children, text, message, spans);
  }
  return spans;
}

/** Of spans that overlap, the one starting first stays; for the same start, the longer one. */
function dropOverlaps(spans: Span[]): Span[] {
  const ordered = [...spans].sort((a, b) => a.from - b.from || b.to - a.to);
  const kept: Span[] = [];
  for (const span of ordered) {
    const previous = kept[kept.length - 1];
    if (previous && span.from < previous.to) continue;
    kept.push(span);
  }
  return kept;
}

function replaceSpans(text: string, spans: Span[]): string {
  let result = '';
  let position = 0;
  for (const span of spans) {
    if (span.from > position) result += text.slice(position, span.from);
    result += span.label;
    position = span.to;
  }
  return result + text.slice(position);
}

/** Convert Beeper/HTML message markup to safe readable plain text. */
export function cleanMessageMarkup(text: string): string {
  if (!text || !/[<&]/.test(text)) return text;
  const prepared = text
    .replace(/<\s*br\s*\/?\s*>/gi, '\n')
    .replace(/<\s*\/\s*(?:p|blockquote|div|li|ul|ol|h[1-6])\s*>/gi, '\n')
    .replace(/<\s*(?:li|ul|ol)(?:\s[^>]*)?>/gi, '\n');
  const document = new DOMParser().parseFromString(prepared, 'text/html');
  document.querySelectorAll('script,style').forEach(element => element.remove());
  return (document.body.textContent ?? '')
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** The text to show for a message: links and mentions as readable labels, markup removed. */
export function formatMessageText(message: BeeperMessage): string {
  const { text, entities } = messageText(message);
  if (!text) return '[media]';
  // Labels go in before the markup is cleaned, while the entity offsets still match the text.
  const spans = dropOverlaps(collectSpans(entities, text, message));
  return cleanMessageMarkup(replaceSpans(text, spans));
}

const DEFAULT_TIMEOUT_MS = 20_000;

/** Stops a cursor that never runs out from paging forever. */
const MAX_CHAT_PAGES = 12;

interface PageOptions {
  cursor?: string;
  direction?: 'after' | 'before';
}

interface ChatListOptions extends PageOptions {
  accountIDs?: string[];
}

interface MessageListOptions extends PageOptions {
  /** Refuse the page if a message from another account is in it. */
  accountID?: string;
}

interface ChatPage {
  chats: BeeperChat[];
  cursor?: string;
  hasMore?: boolean;
}

interface MessagePage {
  messages: BeeperMessage[];
  cursor?: string;
  hasMore?: boolean;
}

/** The server root without /v1. Any query or hash is dropped, so a token pasted into the URL is never sent along. */
function serverRoot(baseUrl: string): string {
  const trimmed = baseUrl.trim();
  if (!trimmed) throw new BeeperApiError('configuration', 'Beeper server URL is required');
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new BeeperApiError('configuration', 'Beeper server URL is invalid');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new BeeperApiError('configuration', 'Beeper server URL must use HTTP or HTTPS');
  }
  url.search = '';
  url.hash = '';
  url.pathname = url.pathname.replace(/\/v1\/?$/, '').replace(/\/$/, '');
  return url.toString().replace(/\/$/, '');
}

const chatPath = (chatID: string) => `/v1/chats/${encodeURIComponent(chatID)}`;

const messagePath = (chatID: string, messageID: string) => `${chatPath(chatID)}/messages/${encodeURIComponent(messageID)}`;

function pageQuery(options: PageOptions = {}): URLSearchParams {
  const query = new URLSearchParams();
  if (options.cursor) query.set('cursor', options.cursor);
  if (options.direction) query.set('direction', options.direction);
  return query;
}

function withQuery(path: string, query: URLSearchParams): string {
  const search = query.toString();
  return search ? `${path}?${search}` : path;
}

/** Beeper versions differ in which key holds a list, so take the first one that has it. */
function isMessage(value: unknown): value is BeeperMessage {
  const message = value as Partial<BeeperMessage> | null;
  return typeof message?.id === 'string' && typeof message.chatID === 'string' && typeof message.timestamp === 'string';
}

function listIn(data: any, ...keys: string[]): any[] {
  for (const key of keys) {
    if (data[key]) return data[key];
  }
  return [];
}

/** oldestCursor is Beeper's cursor for the next older page; plain `cursor` is the fallback. */
function pageInfo(data: any): { cursor?: string; hasMore: boolean } {
  return { cursor: data.oldestCursor || data.cursor, hasMore: !!data.hasMore };
}

export class BeeperClient {
  private readonly baseUrl: string;
  private readonly token: string;
  private readonly timeoutMs: number;
  private readonly transport: BeeperTransport;

  constructor(config: BeeperConfig) {
    this.baseUrl = serverRoot(config.baseUrl);
    this.token = config.token;
    this.timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.transport = config.transport ?? { request: (path, init) => fetch(this.baseUrl + path, init) };
  }

  getInfo(): Promise<{ app?: { version: string } }> {
    return this.getJson('/v1/info');
  }

  async listAccounts(): Promise<BeeperAccount[]> {
    const data = await this.getJson('/v1/accounts');
    return Array.isArray(data) ? data : listIn(data, 'accounts', 'items');
  }

  async listChats(options?: ChatListOptions): Promise<ChatPage> {
    const accountIDs = options?.accountIDs ?? [];
    const query = pageQuery(options);
    for (const accountID of accountIDs) query.append('accountIDs', accountID);
    const data = await this.getJson(withQuery('/v1/chats', query));
    const chats: BeeperChat[] = listIn(data, 'items', 'chats');
    if (accountIDs.length && chats.some(chat => !accountIDs.includes(chat.accountID))) {
      throw new BeeperApiError('server', 'Beeper returned a chat outside the requested account');
    }
    return { chats, ...pageInfo(data) };
  }

  /** Pages back through the chat list (Beeper gives about 25 per page) until it has `max` chats or runs out. */
  async listChatsUpTo(max: number, options?: { accountIDs?: string[] }, onPartial?: (chats: BeeperChat[]) => void): Promise<{ chats: BeeperChat[]; cursor?: string }> {
    const byId = new Map<string, BeeperChat>();
    const firstChats = () => [...byId.values()].slice(0, max);
    let cursor: string | undefined;
    for (let page = 0; page < MAX_CHAT_PAGES; page++) {
      const direction = cursor ? 'before' : undefined;
      // A later page failing (rate limit, hiccup) shouldn't throw away the pages we already have.
      // Only a failed first page counts as an error.
      const result = await this.listChats({ cursor, direction, accountIDs: options?.accountIDs }).catch(error => {
        if (byId.size) return null;
        throw error;
      });
      if (!result?.chats.length) break;
      for (const chat of result.chats) {
        if (!byId.has(chat.id)) byId.set(chat.id, chat);
      }
      cursor = result.cursor;
      // Report after every page so the first 25 chats show up without waiting for the whole crawl
      onPartial?.(firstChats());
      if (byId.size >= max || !result.hasMore || !cursor) break;
    }
    return { chats: firstChats(), cursor };
  }

  async getChat(chatID: string): Promise<BeeperChat> {
    return this.getJson(chatPath(chatID));
  }

  async listMessages(chatID: string, options?: MessageListOptions): Promise<MessagePage> {
    const data = await this.getJson(withQuery(`${chatPath(chatID)}/messages`, pageQuery(options)));
    const messages: BeeperMessage[] = listIn(data, 'items', 'messages').map(unwrapText);
    if (messages.some(message => message.chatID !== chatID)) {
      throw new BeeperApiError('server', 'Beeper returned a message outside the requested chat');
    }
    if (options?.accountID && messages.some(message => message.accountID !== options.accountID)) {
      throw new BeeperApiError('server', 'Beeper returned a message outside the requested account');
    }
    return { messages, ...pageInfo(data) };
  }

  /** The messages a live event carries, checked and cleaned up like listMessages. Empty if it carries none. */
  messagesFromEvent(event: BeeperLiveEvent, accountID: string): BeeperMessage[] {
    if (event.type !== 'message.upserted' || !Array.isArray(event.entries)) return [];
    return event.entries.filter((entry): entry is BeeperMessage => isMessage(entry) && entry.chatID === event.chatID && entry.accountID === accountID).map(unwrapText);
  }

  /** Drafts sync across Beeper devices. Beeper won't overwrite a non-empty draft, so we clear it first. */
  async updateDraft(chatID: string, text: string | null): Promise<void> {
    await this.send('PATCH', chatPath(chatID), { draft: null });
    if (text?.trim()) await this.send('PATCH', chatPath(chatID), { draft: { text } });
  }

  async sendMessage(chatID: string, payload: SendMessagePayload): Promise<{ pendingMessageID: string }> {
    const response = await this.send('POST', `${chatPath(chatID)}/messages`, payload);
    return response.json();
  }

  /** Used for voice notes and other files. Pass the returned uploadID to sendAttachment. */
  async uploadAssetBase64(content: string, fileName: string, mimeType: string): Promise<{ uploadID: string; duration?: number }> {
    const response = await this.send('POST', '/v1/assets/upload/base64', { content, fileName, mimeType });
    const upload = await response.json();
    if (!upload.uploadID) throw new Error('Upload returned no uploadID');
    const duration = typeof upload.duration === 'number' ? upload.duration : undefined;
    return { uploadID: upload.uploadID, duration };
  }

  async sendAttachment(
    chatID: string,
    attachment: { uploadID: string; type?: string; mimeType?: string; fileName?: string; duration?: number },
    text = '',
    replyToMessageID?: string,
  ): Promise<{ pendingMessageID: string }> {
    const reply = replyToMessageID ? { replyToMessageID } : {};
    const response = await this.send('POST', `${chatPath(chatID)}/messages`, { text, attachment, ...reply });
    return response.json();
  }

  /** Marks the chat read up to messageID. On WhatsApp this also sends the "seen" receipt. */
  async markRead(chatID: string, messageID?: string): Promise<void> {
    await this.send('POST', `${chatPath(chatID)}/read`, messageID ? { messageID } : {});
  }

  async addReaction(chatID: string, messageID: string, reactionKey: string): Promise<void> {
    await this.send('POST', `${messagePath(chatID, messageID)}/reactions`, { reactionKey });
  }

  /** Only removes our own reaction. */
  async removeReaction(chatID: string, messageID: string, reactionKey: string): Promise<void> {
    await this.send('DELETE', `${messagePath(chatID, messageID)}/reactions/${encodeURIComponent(reactionKey)}`);
  }

  async searchChats(query: string): Promise<BeeperChat[]> {
    const data = await this.getJson(`/v1/chats/search?q=${encodeURIComponent(query)}`);
    return listIn(data, 'items', 'chats');
  }

  async searchMessages(query: string): Promise<{ messages: BeeperMessage[] }> {
    const data = await this.getJson(`/v1/messages/search?q=${encodeURIComponent(query)}`);
    const messages = Array.isArray(data.messages) ? data.messages.map(unwrapText) : [];
    return { ...data, messages };
  }

  archiveChat(chatID: string): Promise<void> {
    return this.setChatArchived(chatID, true);
  }

  /** Archive or return a chat to the active inbox. */
  async setChatArchived(chatID: string, archived: boolean): Promise<void> {
    await this.send('POST', `${chatPath(chatID)}/archive`, { archived });
  }

  /** Live events, if the connection carries them (the relay does). Returns a stop function, a no-op otherwise. */
  onLiveEvent(listener: (event: BeeperLiveEvent) => void): () => void {
    return this.transport.onEvent?.(listener) ?? (() => {});
  }

  private headers(): Record<string, string> {
    return { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' };
  }

  private async getJson(path: string): Promise<any> {
    const response = await this.request(path, { headers: this.headers() });
    return response.json();
  }

  private send(method: 'POST' | 'PATCH' | 'DELETE', path: string, body?: object): Promise<Response> {
    const init: RequestInit = { method, headers: this.headers() };
    if (body) init.body = JSON.stringify(body);
    return this.request(path, init);
  }

  private async request(path: string, init: RequestInit): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.transport.request(path, { ...init, signal: controller.signal });
      if (!response.ok) {
        await response.arrayBuffer().catch(() => undefined);
        throw errorForStatus(response.status);
      }
      return response;
    } catch (error) {
      if (error instanceof BeeperApiError) throw error;
      if (controller.signal.aborted) throw new BeeperApiError('timeout', 'Beeper request timed out');
      throw new BeeperApiError('network', 'Could not reach the configured Beeper server');
    } finally {
      clearTimeout(timer);
    }
  }
}

export default BeeperClient;
