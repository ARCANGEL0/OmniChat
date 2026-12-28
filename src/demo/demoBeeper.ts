import type { DemoData } from './demoData';

export interface DemoResponse {
  status: number;
  type: string;
  body: string | Uint8Array;
}

/** Bytes for an `mxc://` source, `'refused'` for view-once media, or undefined when unknown. */
export type DemoAssets = (source: string) => Promise<{ type: string; bytes: Uint8Array } | 'refused' | undefined>;

/** A 16 px PNG for avatars and the Japanese group image. */
const FIXTURE_IMAGE = 'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAH0lEQVR4nGMQCdjy//9/4kkGklQDSYZRG0ZtGDI2AAD14QqfZ+BwuQAAAABJRU5ErkJggg==';

const json = (value: unknown, status = 200): DemoResponse => ({ status, type: 'application/json', body: JSON.stringify(value) });

/**
 * Beeper Desktop's API answered from memory: enough for every screen of the app.
 * The dev mock server and the in-app demo both run on it, so they behave the same.
 */
export function createDemoBeeper(data: DemoData, assets: DemoAssets) {
  const { accounts, chats, messages } = data;
  const previewFor = (chatID: string) => messages
    .filter(message => message.chatID === chatID && message.type !== 'REACTION')
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))[0];

  return async function handle(method: string, url: string, body = ''): Promise<DemoResponse> {
    const [path, search = ''] = url.split('?');
    const query = new URLSearchParams(search);
    const payload = () => JSON.parse(body || '{}');

    if (path === '/v1/info') return json({ app: { version: 'demo' } });
    if (path.startsWith('/v1/stt') && method === 'POST') return json({ text: 'This is a demo transcript' });
    if (path.startsWith('/v1/rewrite') && method === 'POST') return json({ choices: [{ message: { content: 'This is a demo transcript, tidied up' } }] });
    if (path === '/v1/assets/fixture-image') return { status: 200, type: 'image/png', body: Uint8Array.from(atob(FIXTURE_IMAGE), char => char.charCodeAt(0)) };
    if (path === '/v1/assets/upload/base64' && method === 'POST') return json({ uploadID: 'demo-upload', duration: 1 });
    if (path === '/v1/assets/serve') {
      const asset = await assets(query.get('url') ?? '');
      if (asset === 'refused') return json({}, 403);
      return asset ? { status: 200, type: asset.type, body: asset.bytes } : json({}, 404);
    }
    if (path === '/v1/accounts') return json({ accounts });
    if (path === '/v1/chats') {
      const ids = query.getAll('accountIDs');
      const items = (ids.length ? chats.filter(chat => ids.includes(chat.accountID)) : chats).map(chat => ({ ...chat, preview: previewFor(chat.id) }));
      return json({ items, hasMore: false });
    }

    const chatPath = path.match(/^\/v1\/chats\/([^/]+)\/(messages|read|archive)$/);
    const chat = chatPath && chats.find(item => item.id === decodeURIComponent(chatPath[1]));
    if (chatPath?.[2] === 'read' && method === 'POST') {
      if (chat) chat.unreadCount = 0;
      return json(chat ?? {});
    }
    if (chatPath?.[2] === 'archive' && method === 'POST') {
      if (chat) chat.isArchived = payload().archived === true;
      return json({});
    }
    if (chatPath?.[2] === 'messages' && method === 'POST') {
      const sent = payload();
      const chatID = decodeURIComponent(chatPath[1]);
      const voice = sent.attachment ? [{ id: `voice-${messages.length}`, type: 'audio', isVoiceNote: true, mimeType: sent.attachment.mimeType, duration: sent.attachment.duration }] : undefined;
      messages.push({ id: `sent-${messages.length}`, chatID, accountID: chat?.accountID ?? accounts[0]?.accountID, senderID: 'self', senderName: 'Me', timestamp: new Date().toISOString(), sortKey: String(Date.now()), type: voice ? 'VOICE' : 'TEXT', text: sent.text || '', ...(voice ? { attachments: voice } : {}), isSender: true });
      if (chat) chat.lastActivity = new Date().toISOString();
      return json({ pendingMessageID: `sent-${messages.length}` });
    }
    if (chatPath?.[2] === 'messages' && method === 'GET') {
      const chatID = decodeURIComponent(chatPath[1]);
      const cursor = query.get('cursor');
      const ordered = messages.filter(message => message.chatID === chatID).sort((a, b) => b.timestamp.localeCompare(a.timestamp));
      const cursorIndex = cursor ? ordered.findIndex(message => message.id === cursor) : -1;
      const start = cursorIndex >= 0 ? cursorIndex + 1 : 0;
      const items = ordered.slice(start, start + 20);
      return json({ items, oldestCursor: items[items.length - 1]?.id, hasMore: start + 20 < ordered.length });
    }
    return json({}, 404);
  };
}
