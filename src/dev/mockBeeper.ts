import fs from 'node:fs';
import nodePath from 'node:path';
import type { Plugin } from 'vite';

/** Synthetic assets for the Media demo chat; read from disk, never bundled. */
const FIXTURE_DIR = nodePath.resolve(__dirname, 'fixtures/media');
const FIXTURE_TYPES: Record<string, string> = {
  'photo.jpg': 'image/jpeg', 'city.jpg': 'image/jpeg', 'poster.jpg': 'image/jpeg', 'dance.gif': 'image/gif',
  'sticker.png': 'image/png', 'clip.mp4': 'video/mp4', 'voice.ogg': 'audio/ogg', 'song.mp3': 'audio/mpeg',
  'report.pdf': 'application/pdf', 'app-release.apk': 'application/vnd.android.package-archive',
  'meeting-notes.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};
const fixture = (name: string) => `mxc://fixture/${name}`;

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

export function mockBeeper(): Plugin {
  const accounts: any[] = [
    { accountID: 'whatsapp-personal', network: 'WhatsApp', bridge: { id: 'local-whatsapp', provider: 'local', type: 'whatsapp' }, status: 'connected', user: { id: 'self-wa', fullName: 'Personal' } },
    { accountID: 'discord-team', network: 'Discord', bridge: { id: 'discordgo', provider: 'cloud', type: 'discordgo' }, status: 'connected', user: { id: 'self-discord', fullName: 'Design team' } },
    { accountID: 'telegram-main', network: 'Telegram', bridge: { id: 'telegram', provider: 'cloud', type: 'telegram' }, status: 'connected', user: { id: 'self-telegram', fullName: 'Personal' } },
  ];
  const chats: any[] = [
    { id: 'media-demo', accountID: 'whatsapp-personal', title: 'Media demo', type: 'single', participants: { items: [], hasMore: false, total: 0 }, lastActivity: '2026-12-25T10:30:00Z', unreadCount: 6, isArchived: false, isMuted: false, isPinned: true },
    { id: 'japanese', accountID: 'whatsapp-personal', title: '日本語のグループ', imgURL: '/v1/assets/fixture-image', type: 'group', participants: { items: [], hasMore: false, total: 3 }, lastActivity: '2026-12-05T10:00:00Z', unreadCount: 2, isArchived: false, isMuted: false, isPinned: false },
    { id: 'maya', accountID: 'whatsapp-personal', title: 'Maya', imgURL: '/v1/assets/fixture-image', type: 'single', participants: { items: [], hasMore: false, total: 0 }, lastActivity: '2026-12-04T10:00:00Z', unreadCount: 2, isArchived: false, isMuted: false, isPinned: false },
    { id: 'alex', accountID: 'whatsapp-personal', title: 'Alex', type: 'single', participants: { items: [], hasMore: false, total: 0 }, lastActivity: '2026-12-03T10:00:00Z', unreadCount: 0, isArchived: false, isMuted: false, isPinned: false },
    { id: 'old-chat', accountID: 'whatsapp-personal', title: 'Archived example', type: 'single', participants: { items: [], hasMore: false, total: 0 }, lastActivity: '2026-12-01T10:00:00Z', unreadCount: 0, isArchived: true, isMuted: false, isPinned: false },
    { id: 'design-room', accountID: 'discord-team', title: 'Design review', type: 'group', participants: { items: [], hasMore: false, total: 4 }, lastActivity: '2026-12-04T09:00:00Z', unreadCount: 4, isArchived: false, isMuted: false, isPinned: false },
    { id: 'telegram-news', accountID: 'telegram-main', title: 'Product notes', type: 'group', participants: { items: [], hasMore: false, total: 8 }, lastActivity: '2026-12-02T09:00:00Z', unreadCount: 0, isArchived: false, isMuted: false, isPinned: false },
  ];
  const media = (id: string, minute: number, isSender: boolean, patch: Record<string, unknown>) => ({
    id, chatID: 'media-demo', accountID: 'whatsapp-personal', senderID: isSender ? 'self' : 'maya', senderName: isSender ? 'Me' : 'Maya',
    timestamp: `2026-12-25T10:${String(minute).padStart(2, '0')}:00Z`, sortKey: String(minute), type: 'TEXT', text: '', isSender, ...patch,
  });
  const messages: any[] = [
    media('md-hello', 1, false, { text: 'Here is everything from the trip' }),
    media('md-photo', 2, false, { type: 'IMAGE', text: 'Look at this view', attachments: [{ id: fixture('photo.jpg'), type: 'img', srcURL: fixture('photo.jpg'), mimeType: 'image/jpeg', fileName: 'photo.jpg', fileSize: 8161, size: { width: 640, height: 360 } }] }),
    media('md-wow', 3, true, { text: 'Wow, that is stunning!' }),
    media('md-city', 4, false, { type: 'IMAGE', attachments: [{ id: fixture('city.jpg'), type: 'img', srcURL: fixture('city.jpg'), mimeType: 'image/jpeg', fileName: 'city.jpg', size: { width: 360, height: 480 } }] }),
    media('md-gif', 5, false, { type: 'IMAGE', attachments: [{ id: fixture('dance.gif'), type: 'img', srcURL: fixture('dance.gif'), mimeType: 'image/gif', isGif: true, size: { width: 200, height: 160 } }] }),
    media('md-sticker', 6, true, { type: 'STICKER', attachments: [{ id: fixture('sticker.png'), type: 'img', srcURL: fixture('sticker.png'), mimeType: 'image/png', isSticker: true, size: { width: 256, height: 256 } }] }),
    media('md-voice', 7, false, { type: 'VOICE', attachments: [{ id: fixture('voice.ogg'), type: 'audio', srcURL: fixture('voice.ogg'), mimeType: 'audio/ogg', isVoiceNote: true, duration: 83, fileName: 'voice.ogg' }] }),
    // The served file is 30 s; the reported duration shows the hour format.
    media('md-podcast', 8, true, { type: 'AUDIO', attachments: [{ id: fixture('song.mp3'), type: 'audio', srcURL: fixture('song.mp3'), mimeType: 'audio/mpeg', duration: 3725, fileName: 'Episode 12 - Long walk.mp3', fileSize: 120389 }] }),
    media('md-video', 9, false, { type: 'VIDEO', text: 'Sunset timelapse', attachments: [{ id: fixture('clip.mp4'), type: 'video', srcURL: fixture('clip.mp4'), mimeType: 'video/mp4', duration: 12, posterImg: fixture('poster.jpg'), size: { width: 320, height: 180 } }] }),
    media('md-pdf', 10, false, { type: 'FILE', attachments: [{ id: fixture('report.pdf'), type: 'unknown', srcURL: fixture('report.pdf'), mimeType: 'application/pdf', fileName: 'Trip report.pdf', fileSize: 1258291 }] }),
    media('md-apk', 11, true, { type: 'FILE', attachments: [{ id: fixture('app-release.apk'), type: 'unknown', srcURL: fixture('app-release.apk'), mimeType: 'application/vnd.android.package-archive', fileName: 'app-release.apk', fileSize: 25270000 }] }),
    media('md-docx', 12, false, { type: 'FILE', attachments: [{ id: fixture('meeting-notes.docx'), type: 'unknown', srcURL: fixture('meeting-notes.docx'), fileName: 'Meeting notes.docx', fileSize: 48213 }] }),
    media('md-once', 13, false, { type: 'IMAGE', attachments: [{ id: fixture('view-once'), type: 'img', srcURL: fixture('view-once'), mimeType: 'image/jpeg', viewOnce: true }] }),
    media('md-jp', 14, false, { text: '写真ありがとう！また今度ね。' }),
    media('md-bye', 15, true, { text: 'See you soon' }),
    { id: 'jp1', chatID: 'japanese', accountID: 'whatsapp-personal', senderID: 'maya', senderName: 'Maya', timestamp: '2026-12-05T10:10:00Z', sortKey: '1', type: 'TEXT', text: '<blockquote>こんにちは<br>元気ですか？</blockquote>', isSender: false },
    { id: 'jp-image', chatID: 'japanese', accountID: 'whatsapp-personal', senderID: 'maya', senderName: 'Maya', timestamp: '2026-12-05T10:12:00Z', sortKey: '2', type: 'IMAGE', text: '', attachments: [{ id: 'fixture-image', type: 'image', url: '/v1/assets/fixture-image', mimeType: 'image/png' }], isSender: false },
    { id: 'm1', chatID: 'maya', accountID: 'whatsapp-personal', senderID: 'maya', senderName: 'Maya', timestamp: '2026-12-04T10:10:00Z', sortKey: '1', type: 'TEXT', text: 'Hey! Are we still on for the design review?', isSender: false },
    { id: 'm2', chatID: 'maya', accountID: 'whatsapp-personal', senderID: 'self', senderName: 'Me', timestamp: '2026-12-04T10:12:00Z', sortKey: '2', type: 'TEXT', text: 'Absolutely. See you at six.', isSender: true, reactions: [{ id: 'maya:✅', participantID: 'maya', reactionKey: '✅', emoji: true }, { id: 'alex:✅', participantID: 'alex', reactionKey: '✅', emoji: true }] },
    { id: 'm3-reaction', chatID: 'maya', accountID: 'whatsapp-personal', senderID: 'maya', senderName: 'Maya', timestamp: '2026-12-04T10:13:00Z', sortKey: '3', type: 'REACTION', linkedMessageID: 'm2', isSender: false },
  ];
  for (let index = 1; index <= 25; index++) {
    messages.push({ id: `old-${index}`, chatID: 'maya', accountID: 'whatsapp-personal', senderID: 'maya', senderName: 'Maya', timestamp: `2026-11-${String(index).padStart(2, '0')}T10:00:00Z`, sortKey: String(index), type: 'TEXT', text: `History message ${index}`, isSender: false });
  }
  const story = loadStory(process.env.OMNICHAT_MOCK_STORY);
  if (story) {
    accounts.splice(0, accounts.length, ...story.accounts);
    chats.splice(0, chats.length, ...story.chats);
    messages.splice(0, messages.length, ...story.messages);
  }
  return {
    name: 'omnichat-mock-beeper',
    configureServer(server) {
      const delayMs = Number(process.env.OMNICHAT_MOCK_DELAY_MS) || 0;
      const previewFor = (chatID: string) => messages
        .filter(message => message.chatID === chatID && message.type !== 'REACTION')
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp))[0];
      server.middlewares.use((req, res, next) => {
        if (process.env.OMNICHAT_MOCK_BEEPER !== '1' || !req.url?.startsWith('/v1/')) return next();
        if (delayMs && req.method === 'GET' && /^\/v1\/(accounts|chats)/.test(req.url)) {
          setTimeout(() => handle(req, res), delayMs);
          return;
        }
        handle(req, res);
      });
      function handle(req: any, res: any) {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
        res.setHeader('Content-Type', 'application/json');
        if (req.method === 'OPTIONS') { res.statusCode = 204; res.end(); return; }
        if (req.headers.authorization !== 'Bearer demo-token') { res.statusCode = 401; res.end('{}'); return; }
        const path = req.url.split('?')[0];
        if (path === '/v1/info') { res.end(JSON.stringify({ app: { version: 'fixture' } })); return; }
        if (path === '/v1/stt' && req.method === 'POST') { req.resume(); req.on('end', () => res.end(JSON.stringify({ text: 'Fixture transcript' }))); return; }
        if (path === '/v1/rewrite' && req.method === 'POST') { req.resume(); req.on('end', () => res.end(JSON.stringify({ choices: [{ message: { content: 'Fixture corrected transcript' } }] }))); return; }
        if (path === '/v1/assets/fixture-image') {
          res.setHeader('Content-Type', 'image/png');
          res.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAH0lEQVR4nGMQCdjy//9/4kkGklQDSYZRG0ZtGDI2AAD14QqfZ+BwuQAAAABJRU5ErkJggg==', 'base64'));
          return;
        }
        if (path === '/v1/assets/upload/base64' && req.method === 'POST') { req.resume(); req.on('end', () => res.end(JSON.stringify({ uploadID: 'fixture-upload', duration: 1 }))); return; }
        if (path === '/v1/widget' && req.method === 'GET') {
          const widgetResponse = {
            title: 'Notifications',
            unreadCount: '2',
            notifications: [
              'Maya — "Are we still on for 6?"',
              'Alex — Design review in 10 min',
              'WhatsApp Group — New message from Sarah',
              'Telegram — Product notes updated',
            ],
          };
          res.end(JSON.stringify(widgetResponse));
          return;
        }
        if (path === '/v1/assets/serve') {
          const source = new URL(req.url, 'http://fixture.local').searchParams.get('url') ?? '';
          if (story && source.startsWith('mxc://story/')) {
            const file = nodePath.join(story.assetDir, nodePath.basename(source.slice('mxc://story/'.length)));
            if (!fs.existsSync(file)) { res.statusCode = 404; res.end('{}'); return; }
            res.setHeader('Content-Type', STORY_TYPES[nodePath.extname(file).toLowerCase()] ?? 'application/octet-stream');
            res.end(fs.readFileSync(file));
            return;
          }
          const name = source.startsWith('mxc://fixture/') ? source.slice('mxc://fixture/'.length) : '';
          if (name === 'view-once') {
            console.warn('[mock-beeper] refused a view-once asset fetch');
            res.statusCode = 403; res.end('{}'); return;
          }
          if (!FIXTURE_TYPES[name]) { res.statusCode = 404; res.end('{}'); return; }
          res.setHeader('Content-Type', FIXTURE_TYPES[name]);
          res.end(fs.readFileSync(nodePath.join(FIXTURE_DIR, name)));
          return;
        }
        const readMatch = path.match(/^\/v1\/chats\/([^/]+)\/read$/);
        if (readMatch && req.method === 'POST') {
          let body = '';
          req.on('data', (chunk: any) => { body += chunk; });
          req.on('end', () => {
            const chat = chats.find(item => item.id === decodeURIComponent(readMatch[1]));
            if (chat) chat.unreadCount = 0;
            console.log(`[mock-beeper] read ${decodeURIComponent(readMatch[1])} through ${JSON.parse(body || '{}').messageID ?? 'latest'}`);
            res.end(JSON.stringify(chat ?? {}));
          });
          return;
        }
        if (path === '/v1/accounts') { res.end(JSON.stringify({ accounts })); return; }
        if (path === '/v1/chats') {
          const query = new URL(req.url, 'http://fixture.local').searchParams;
          const ids = query.getAll('accountIDs');
          const items = (ids.length ? chats.filter(chat => ids.includes(chat.accountID)) : chats)
            .map(chat => ({ ...chat, preview: previewFor(chat.id) }));
          res.end(JSON.stringify({ items, hasMore: false }));
          return;
        }
        const messageMatch = path.match(/^\/v1\/chats\/([^/]+)\/messages$/);
        if (messageMatch && req.method === 'POST') {
          let body = '';
          req.on('data', (chunk: any) => { body += chunk; });
          req.on('end', () => {
            const payload = JSON.parse(body || '{}');
            const chatID = decodeURIComponent(messageMatch[1]);
            const accountID = chats.find(chat => chat.id === chatID)?.accountID ?? 'whatsapp-personal';
            const voice = payload.attachment ? [{ id: `voice-${messages.length}`, type: 'audio', isVoiceNote: true, mimeType: payload.attachment.mimeType, duration: payload.attachment.duration }] : undefined;
            messages.push({ id: `sent-${messages.length}`, chatID, accountID, senderID: 'self', senderName: 'Me', timestamp: new Date().toISOString(), sortKey: String(Date.now()), type: voice ? 'VOICE' : 'TEXT', text: payload.text || '', ...(voice ? { attachments: voice } : {}), isSender: true });
            const chat = chats.find(item => item.id === chatID);
            if (chat) chat.lastActivity = new Date().toISOString();
            res.end(JSON.stringify({ pendingMessageID: `sent-${messages.length}` }));
          });
          return;
        }
        if (messageMatch && req.method === 'GET') {
          const chatID = decodeURIComponent(messageMatch[1]);
          const query = new URL(req.url, 'http://fixture.local').searchParams;
          const cursor = query.get('cursor');
          const ordered = messages.filter(message => message.chatID === chatID).sort((a, b) => b.timestamp.localeCompare(a.timestamp));
          const cursorIndex = cursor ? ordered.findIndex(message => message.id === cursor) : -1;
          const start = cursorIndex >= 0 ? cursorIndex + 1 : 0;
          const items = ordered.slice(start, start + 20);
          res.end(JSON.stringify({ items, oldestCursor: items[items.length - 1]?.id, hasMore: start + 20 < ordered.length }));
          return;
        }
        const archiveMatch = path.match(/^\/v1\/chats\/([^/]+)\/archive$/);
        if (archiveMatch && req.method === 'POST') {
          let body = '';
          req.on('data', (chunk: any) => { body += chunk; });
          req.on('end', () => {
            const archived = JSON.parse(body || '{}').archived === true;
            const chat = chats.find(item => item.id === decodeURIComponent(archiveMatch[1]));
            if (chat) chat.isArchived = archived;
            res.end('{}');
          });
          return;
        }
        res.statusCode = 404;
        res.end('{}');
      }
    },
  };
}
