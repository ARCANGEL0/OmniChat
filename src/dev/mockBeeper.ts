import type { Plugin } from 'vite';

export function mockBeeper(): Plugin {
  const accounts = [
    { accountID: 'whatsapp-personal', network: 'WhatsApp', bridge: { id: 'local-whatsapp', provider: 'local', type: 'whatsapp' }, status: 'connected', user: { id: 'self-wa', fullName: 'Personal' } },
    { accountID: 'discord-team', network: 'Discord', bridge: { id: 'discordgo', provider: 'cloud', type: 'discordgo' }, status: 'connected', user: { id: 'self-discord', fullName: 'Design team' } },
    { accountID: 'telegram-main', network: 'Telegram', bridge: { id: 'telegram', provider: 'cloud', type: 'telegram' }, status: 'connected', user: { id: 'self-telegram', fullName: 'Personal' } },
  ];
  const chats = [
    { id: 'japanese', accountID: 'whatsapp-personal', title: '日本語のグループ', imgURL: '/v1/assets/fixture-image', type: 'group', participants: { items: [], hasMore: false, total: 3 }, lastActivity: '2026-12-05T10:00:00Z', unreadCount: 2, isArchived: false, isMuted: false, isPinned: false },
    { id: 'maya', accountID: 'whatsapp-personal', title: 'Maya', imgURL: '/v1/assets/fixture-image', type: 'single', participants: { items: [], hasMore: false, total: 0 }, lastActivity: '2026-12-04T10:00:00Z', unreadCount: 2, isArchived: false, isMuted: false, isPinned: false },
    { id: 'alex', accountID: 'whatsapp-personal', title: 'Alex', type: 'single', participants: { items: [], hasMore: false, total: 0 }, lastActivity: '2026-12-03T10:00:00Z', unreadCount: 0, isArchived: false, isMuted: false, isPinned: false },
    { id: 'old-chat', accountID: 'whatsapp-personal', title: 'Archived example', type: 'single', participants: { items: [], hasMore: false, total: 0 }, lastActivity: '2026-12-01T10:00:00Z', unreadCount: 0, isArchived: true, isMuted: false, isPinned: false },
    { id: 'design-room', accountID: 'discord-team', title: 'Design review', type: 'group', participants: { items: [], hasMore: false, total: 4 }, lastActivity: '2026-12-04T09:00:00Z', unreadCount: 4, isArchived: false, isMuted: false, isPinned: false },
    { id: 'telegram-news', accountID: 'telegram-main', title: 'Product notes', type: 'group', participants: { items: [], hasMore: false, total: 8 }, lastActivity: '2026-12-02T09:00:00Z', unreadCount: 0, isArchived: false, isMuted: false, isPinned: false },
  ];
  const messages = [
    { id: 'jp1', chatID: 'japanese', accountID: 'whatsapp-personal', senderID: 'maya', senderName: 'Maya', timestamp: '2026-12-05T10:10:00Z', sortKey: '1', type: 'TEXT', text: '<blockquote>こんにちは<br>元気ですか？</blockquote>', isSender: false },
    { id: 'jp-image', chatID: 'japanese', accountID: 'whatsapp-personal', senderID: 'maya', senderName: 'Maya', timestamp: '2026-12-05T10:12:00Z', sortKey: '2', type: 'IMAGE', text: '', attachments: [{ id: 'fixture-image', type: 'image', url: '/v1/assets/fixture-image', mimeType: 'image/png' }], isSender: false },
    { id: 'm1', chatID: 'maya', accountID: 'whatsapp-personal', senderID: 'maya', senderName: 'Maya', timestamp: '2026-12-04T10:10:00Z', sortKey: '1', type: 'TEXT', text: 'Hey! Are we still on for the design review?', isSender: false },
    { id: 'm2', chatID: 'maya', accountID: 'whatsapp-personal', senderID: 'self', senderName: 'Me', timestamp: '2026-12-04T10:12:00Z', sortKey: '2', type: 'TEXT', text: 'Absolutely. See you at six.', isSender: true, reactions: [{ id: 'maya:✅', participantID: 'maya', reactionKey: '✅', emoji: true }, { id: 'alex:✅', participantID: 'alex', reactionKey: '✅', emoji: true }] },
    { id: 'm3-reaction', chatID: 'maya', accountID: 'whatsapp-personal', senderID: 'maya', senderName: 'Maya', timestamp: '2026-12-04T10:13:00Z', sortKey: '3', type: 'REACTION', linkedMessageID: 'm2', isSender: false },
  ];
  for (let index = 1; index <= 25; index++) {
    messages.push({ id: `old-${index}`, chatID: 'maya', accountID: 'whatsapp-personal', senderID: 'maya', senderName: 'Maya', timestamp: `2026-11-${String(index).padStart(2, '0')}T10:00:00Z`, sortKey: String(index), type: 'TEXT', text: `History message ${index}`, isSender: false });
  }
  return {
    name: 'omnichat-mock-beeper',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (process.env.OMNICHAT_MOCK_BEEPER !== '1' || !req.url?.startsWith('/v1/')) return next();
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
        if (path === '/v1/accounts') { res.end(JSON.stringify({ accounts })); return; }
        if (path === '/v1/chats') {
          const query = new URL(req.url, 'http://fixture.local').searchParams;
          const ids = query.getAll('accountIDs');
          const items = ids.length ? chats.filter(chat => ids.includes(chat.accountID)) : chats;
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
            messages.push({ id: `sent-${messages.length}`, chatID, accountID: 'whatsapp-personal', senderID: 'self', senderName: 'Me', timestamp: new Date().toISOString(), sortKey: String(messages.length + 1), type: payload.attachment ? 'VOICE' : 'TEXT', text: payload.text || 'Voice note', isSender: true });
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
      });
    },
  };
}
