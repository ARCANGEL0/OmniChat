import { afterEach, describe, expect, it, vi } from 'vitest';
import { avatarUrlForChat, imageAttachmentFor, loadMessageImage, resolveBeeperAssetUrl } from '../src/glasses/messageMedia';
import type { BeeperChat } from '../src/services/beeperClient';

afterEach(() => vi.unstubAllGlobals());

const config = { baseUrl: 'http://beeper.test:23373/v1/', token: 'secret' };

describe('real Beeper asset URLs', () => {
  it.each(['mxc://server/image', 'localmxc://server/image'])('routes %s through authenticated Beeper asset serving', raw => {
    expect(resolveBeeperAssetUrl(raw, config.baseUrl)).toBe(`http://beeper.test:23373/v1/assets/serve?url=${encodeURIComponent(raw)}`);
  });

  it('keeps relative assets on the configured origin', () => {
    expect(resolveBeeperAssetUrl('/v1/assets/fixture', config.baseUrl)).toBe('http://beeper.test:23373/v1/assets/fixture');
  });

  it('recognizes Beeper img attachments and downloads mxc bytes with auth', async () => {
    const attachment = { id: 'image', type: 'img', mimeType: 'image/jpeg', srcURL: 'mxc://server/image' };
    expect(imageAttachmentFor({ attachments: [attachment] } as any)).toBe(attachment);
    const fetchMock = vi.fn().mockResolvedValue(new Response(new Uint8Array([1, 2, 3]), { status: 200 }));
    const bitmap = { close: vi.fn() };
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue(bitmap));
    expect(await loadMessageImage(attachment, config, fetchMock)).toBe(bitmap);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/v1/assets/serve?url=mxc%3A%2F%2Fserver%2Fimage');
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer secret');
  });

  it('uses chat or non-self participant avatar metadata', () => {
    const chat = { imgURL: 'mxc://chat/avatar', participants: { items: [{ isSelf: true, imgURL: 'mxc://self' }] } } as unknown as BeeperChat;
    expect(avatarUrlForChat(chat)).toBe('mxc://chat/avatar');
    expect(avatarUrlForChat({ participants: { items: [{ isSelf: true, imgURL: 'mxc://self' }, { isSelf: false, imgURL: 'mxc://other' }] } } as unknown as BeeperChat)).toBe('mxc://other');
    expect(avatarUrlForChat({ imgURL: 'C:\\Users\\name\\avatar.jpg' } as BeeperChat)).toBe('file:///C:/Users/name/avatar.jpg');
  });
});
