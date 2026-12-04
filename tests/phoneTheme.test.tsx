import '@testing-library/jest-dom/vitest';
import { render } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import '../src/phone/styles/tokens.css';
import '../src/phone/styles/app.css';
import '../src/phone/styles/conversation.css';
import { ConversationScreen } from '../src/phone/screens/ConversationScreen';
import type { BeeperChat, BeeperMessage } from '../src/services/beeperClient';

const chat: BeeperChat = { id: 'chat-1', accountID: 'wa-main', title: 'Maya', type: 'single', participants: { items: [], hasMore: false, total: 0 }, lastActivity: '2026-01-01T00:00:00Z', unreadCount: 0, isArchived: false, isMuted: false, isPinned: false };
const message: BeeperMessage = { id: 'm1', chatID: 'chat-1', accountID: 'wa-main', senderID: 'self', senderName: 'Me', timestamp: '2026-01-01T00:00:00Z', sortKey: '1', type: 'TEXT', text: 'Hello', isSender: true };

beforeAll(() => {
  const style = document.createElement('style');
  style.textContent = ['tokens.css', 'app.css', 'conversation.css']
    .map(file => readFileSync(resolve(process.cwd(), 'src/phone/styles', file), 'utf8'))
    .join('\n');
  document.head.appendChild(style);
});

describe('midnight phone theme', () => {
  it('uses the midnight canvas and floating composer', () => {
    render(<ConversationScreen chat={chat} messages={[message]} onSend={async () => undefined} onBack={() => undefined} onArchive={() => undefined} />);
    expect(getComputedStyle(document.documentElement).getPropertyValue('--canvas').trim()).toBe('#070b14');
    expect(getComputedStyle(document.body).backgroundColor).toBe('rgb(7, 11, 20)');
    const composer = document.querySelector('.composer')!;
    expect(getComputedStyle(composer).position).toBe('sticky');
    expect(getComputedStyle(composer).bottom).toBe('12px');
    expect(getComputedStyle(composer).borderRadius).toBe('18px');
  });

  it('keeps outgoing and incoming bubbles distinct in the dark theme', () => {
    render(<ConversationScreen chat={chat} messages={[message, { ...message, id: 'm2', isSender: false }]} onSend={async () => undefined} onBack={() => undefined} onArchive={() => undefined} />);
    const outgoing = document.querySelector('.outgoing .message-bubble')!;
    const incoming = document.querySelector('.incoming .message-bubble')!;
    expect(getComputedStyle(outgoing).backgroundColor).toBe('rgb(63, 95, 213)');
    expect(getComputedStyle(incoming).backgroundColor).toBe('rgb(20, 31, 49)');
    expect(getComputedStyle(outgoing).borderRadius).toBe('18px 18px 5px 18px');
    expect(getComputedStyle(incoming).borderRadius).toBe('18px 18px 18px 5px');
  });
});
