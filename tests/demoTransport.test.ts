import { describe, expect, it, vi } from 'vitest';
import { createDemoTransport, DEMO_BASE_URL } from '../src/services/demoTransport';
import { BeeperClient } from '../src/services/beeperClient';
import { beeperFetch } from '../src/services/beeperTransport';

const demoClient = () => {
  const transport = createDemoTransport();
  return { transport, client: new BeeperClient({ baseUrl: DEMO_BASE_URL, token: 'demo', transport }) };
};

describe('demo transport', () => {
  it('serves the demo networks and chats with previews', async () => {
    const { client } = demoClient();
    const accounts = await client.listAccounts();
    expect(accounts.map(account => account.network)).toEqual(['WhatsApp', 'Discord', 'Telegram']);
    const { chats } = await client.listChats({ accountIDs: ['whatsapp-personal'] });
    expect(chats.find(chat => chat.id === 'media-demo')?.preview).toBeTruthy();
  });

  it('keeps sent messages for the rest of the session', async () => {
    const { client } = demoClient();
    await client.sendMessage('alex', { text: 'Hello from the demo' });
    const page = await client.listMessages('alex');
    expect(page.messages[0].text).toBe('Hello from the demo');
  });

  it('serves bundled media and refuses view-once media', async () => {
    const { transport } = demoClient();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array([1, 2, 3]))));
    const photo = await beeperFetch({ baseUrl: DEMO_BASE_URL, token: 'demo', transport }, `${DEMO_BASE_URL}/v1/assets/serve?url=${encodeURIComponent('mxc://fixture/photo.jpg')}`);
    expect(photo.headers.get('Content-Type')).toBe('image/jpeg');
    expect(new Uint8Array(await photo.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    const once = await transport.request(`/v1/assets/serve?url=${encodeURIComponent('mxc://fixture/view-once')}`);
    expect(once.status).toBe(403);
    vi.unstubAllGlobals();
  });

  it('answers demo speech and rewrite calls', async () => {
    const { transport } = demoClient();
    const stt = await transport.fetchRemote(`${DEMO_BASE_URL}/v1/stt`, { method: 'POST', body: new FormData() });
    expect((await stt.json()).text).toMatch(/demo/i);
  });
});
