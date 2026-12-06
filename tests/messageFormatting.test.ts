import { afterEach, describe, expect, it, vi } from 'vitest';
import { BeeperClient, formatMessageText, type BeeperMessage } from '../src/services/beeperClient';

afterEach(() => vi.unstubAllGlobals());

const message = (text: string, extra: Partial<BeeperMessage> = {}): BeeperMessage => ({
  id: 'm1', chatID: 'chat', accountID: 'account', senderID: 'sender', senderName: 'Maya',
  timestamp: '2026-01-01T00:00:00Z', sortKey: '1', type: 'TEXT', text, isSender: false, ...extra,
});

describe('message markup cleanup', () => {
  it('turns block markup into plain readable text', () => {
    expect(formatMessageText(message('<blockquote>Hello<br><strong>world</strong></blockquote><p>Next &amp; final</p>')))
      .toBe('Hello\nworld\nNext & final');
  });

  it('removes script and style contents but preserves ordinary angle-bracket text', () => {
    expect(formatMessageText(message('<script>alert(1)</script><style>x</style>hello <3 &lt;safe&gt;')))
      .toBe('hello <3 <safe>');
  });

  it('cleans markup after applying text entities without breaking their offsets', () => {
    const formatted = formatMessageText(message('Hello <br>world', {
      textEntities: [{ from: 0, to: 5, link: 'https://example.test' }],
    }));
    expect(formatted).toBe('Hello\nworld');
  });
});

describe('quoted attachment replies', () => {
  it('includes the exact replyToMessageID in attachment payloads', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"pendingMessageID":"pending"}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const client = new BeeperClient({ baseUrl: 'https://beeper.example.test', token: 'token' });
    await client.sendAttachment('chat', { uploadID: 'upload', type: 'voice-note' }, '', 'message-42');
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toEqual({ text: '', attachment: { uploadID: 'upload', type: 'voice-note' }, replyToMessageID: 'message-42' });
  });
});
