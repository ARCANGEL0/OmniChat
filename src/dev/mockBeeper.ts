import fs from 'node:fs';
import nodePath from 'node:path';
import type { Plugin } from 'vite';
import { createDemoBeeper } from '../demo/demoBeeper';
import { ASSET_TYPES, demoData } from '../demo/demoData';

/** The demo's media, read from disk here; the in-app demo bundles a few of them. */
const ASSET_DIR = nodePath.resolve(__dirname, '../demo/assets');
const STORY_TYPES: Record<string, string> = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.pdf': 'application/pdf' };

/**
 * OMNICHAT_MOCK_STORY=<story.json> swaps the fixture for a curated cast, for
 * screenshots and videos. Times are given as minutesAgo so everything reads
 * as today; attachments named story://<file> are served from `assetDir`
 * (relative to the JSON file).
 */
function loadStory(file?: string) {
  if (!file) return undefined;
  const path = nodePath.resolve(file);
  const data = JSON.parse(fs.readFileSync(path, 'utf8'));
  const at = (minutesAgo = 0) => new Date(Date.now() - minutesAgo * 60_000).toISOString();
  const assetDir = nodePath.resolve(nodePath.dirname(path), data.assetDir ?? '.');
  const accounts = data.accounts.map((account: any) => ({
    accountID: account.id, network: account.network, status: account.status ?? 'connected',
    bridge: { id: account.bridge, provider: 'cloud', type: account.bridge }, user: { id: `self-${account.id}`, fullName: account.name },
  }));
  const chats = data.chats.map((chat: any) => ({
    id: chat.id, accountID: chat.account, title: chat.title, type: chat.group ? 'group' : 'single', imgURL: chat.avatar ? `mxc://story/${chat.avatar}` : undefined,
    participants: { items: [], hasMore: false, total: chat.group ?? 0 }, lastActivity: at(chat.minutesAgo), unreadCount: chat.unread ?? 0,
    isArchived: Boolean(chat.archived), isMuted: Boolean(chat.muted), isPinned: Boolean(chat.pinned),
  }));
  const messages = data.messages.map((message: any, index: number) => {
    const chat = chats.find((item: any) => item.id === message.chat);
    const mine = message.from === 'me';
    const attachment = message.attachment && {
      id: `mxc://story/${message.attachment.file ?? `item-${index}`}`, type: message.attachment.type ?? 'img',
      ...(message.attachment.file ? { srcURL: `mxc://story/${message.attachment.file}` } : {}),
      ...message.attachment,
    };
    return {
      id: `story-${index}`, chatID: message.chat, accountID: chat?.accountID, senderID: mine ? 'self' : message.from, senderName: mine ? 'Me' : message.from,
      timestamp: at(message.minutesAgo), sortKey: String(1000 + index), type: message.kind ?? (attachment ? 'IMAGE' : 'TEXT'),
      text: message.text ?? '', isSender: mine, ...(attachment ? { attachments: [attachment] } : {}),
    };
  });
  return { accounts, chats, messages, assetDir };
}

/**
 * OMNICHAT_MOCK_BEEPER=1 serves Beeper Desktop's API from the dev server, with the demo cast
 * (or OMNICHAT_MOCK_STORY) and the token `demo-token`.
 */
export function mockBeeper(): Plugin {
  const story = loadStory(process.env.OMNICHAT_MOCK_STORY);
  const data = story ?? demoData();
  const beeper = createDemoBeeper(data, async source => {
    if (story && source.startsWith('mxc://story/')) {
      const file = nodePath.join(story.assetDir, nodePath.basename(source.slice('mxc://story/'.length)));
      return fs.existsSync(file) ? { type: STORY_TYPES[nodePath.extname(file).toLowerCase()] ?? 'application/octet-stream', bytes: fs.readFileSync(file) } : undefined;
    }
    const name = source.startsWith('mxc://fixture/') ? source.slice('mxc://fixture/'.length) : '';
    if (name === 'view-once') {
      console.warn('[mock-beeper] refused a view-once asset fetch');
      return 'refused';
    }
    return ASSET_TYPES[name] ? { type: ASSET_TYPES[name], bytes: fs.readFileSync(nodePath.join(ASSET_DIR, name)) } : undefined;
  });

  return {
    name: 'omnichat-mock-beeper',
    configureServer(server) {
      const delayMs = Number(process.env.OMNICHAT_MOCK_DELAY_MS) || 0;
      server.middlewares.use((req, res, next) => {
        if (process.env.OMNICHAT_MOCK_BEEPER !== '1' || !req.url?.startsWith('/v1/')) return next();
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
        if (req.method === 'OPTIONS') { res.statusCode = 204; res.end(); return; }
        if (req.headers.authorization !== 'Bearer demo-token') { res.statusCode = 401; res.end('{}'); return; }
        if (req.url.startsWith('/v1/widget')) {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ title: 'Notifications', unreadCount: '2', notifications: ['Maya — "Are we still on for 6?"', 'Alex — Design review in 10 min', 'WhatsApp Group — New message from Sarah', 'Telegram — Product notes updated'] }));
          return;
        }
        let body = '';
        req.on('data', (chunk: any) => { body += chunk; });
        req.on('end', () => {
          const delay = delayMs && req.method === 'GET' && /^\/v1\/(accounts|chats)/.test(req.url!) ? delayMs : 0;
          setTimeout(() => void beeper(req.method ?? 'GET', req.url!, body).then(answer => {
            res.statusCode = answer.status;
            res.setHeader('Content-Type', answer.type);
            res.end(typeof answer.body === 'string' ? answer.body : Buffer.from(answer.body));
          }), delay);
        });
      });
    },
  };
}
