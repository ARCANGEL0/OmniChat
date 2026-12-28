/** Content types of the files in src/demo/assets, by file name. */
export const ASSET_TYPES: Record<string, string> = {
  'photo.jpg': 'image/jpeg', 'city.jpg': 'image/jpeg', 'poster.jpg': 'image/jpeg', 'dance.gif': 'image/gif',
  'sticker.png': 'image/png', 'clip.mp4': 'video/mp4', 'voice.ogg': 'audio/ogg', 'song.mp3': 'audio/mpeg',
  'report.pdf': 'application/pdf', 'app-release.apk': 'application/vnd.android.package-archive',
  'meeting-notes.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

export const fixture = (name: string) => `mxc://fixture/${name}`;

export interface DemoData {
  accounts: any[];
  chats: any[];
  messages: any[];
}

/**
 * The cast used by the dev mock server and the in-app demo: three networks, a Media demo
 * chat with every attachment kind, Japanese text, reactions and a long history to page through.
 */
export function demoData(): DemoData {
  const accounts = [
    { accountID: 'whatsapp-personal', network: 'WhatsApp', bridge: { id: 'local-whatsapp', provider: 'local', type: 'whatsapp' }, status: 'connected', user: { id: 'self-wa', fullName: 'Personal' } },
    { accountID: 'discord-team', network: 'Discord', bridge: { id: 'discordgo', provider: 'cloud', type: 'discordgo' }, status: 'connected', user: { id: 'self-discord', fullName: 'Design team' } },
    { accountID: 'telegram-main', network: 'Telegram', bridge: { id: 'telegram', provider: 'cloud', type: 'telegram' }, status: 'connected', user: { id: 'self-telegram', fullName: 'Personal' } },
  ];
  const chats = [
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
  return { accounts, chats, messages };
}
