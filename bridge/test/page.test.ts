import { afterAll, describe, expect, it } from 'bun:test';
import { startPage, type PageActions } from '../src/page';

const saved: { token?: string; startAtLogin?: boolean; newCodes: number } = { newCodes: 0 };
const actions: PageActions = {
  state: async () => ({ beeper: 'signed-out', relay: 'online', phones: 0, typedCode: 'ABCD EFGH', startAtLogin: false }),
  qrText: () => 'omnichat-pair:v1:ABCDEFGH',
  startSignIn: async redirectUri => ({ url: `http://beeper.test/authorize?redirect=${encodeURIComponent(redirectUri)}`, state: 'expected-state', finish: async code => ({ token: `token-for-${code}`, clientId: 'client' }) }),
  saveToken: token => void (saved.token = token),
  setStartAtLogin: enabled => void (saved.startAtLogin = enabled),
  newPairingCode: () => void saved.newCodes++,
};
const page = startPage('k3y', actions, 0)!;
afterAll(() => page.stop());
const base = page.url.replace(/\/\?key=.*$/, '');
const get = (path: string, headers: Record<string, string> = {}) => fetch(base + path, { headers, redirect: 'manual' });

describe('local page', () => {
  it('serves the page and the pairing QR with the key', async () => {
    const html = await (await get('/?key=k3y')).text();
    expect(html).toContain('OmniChat Bridge');
    const qr = await get('/qr.svg?key=k3y');
    expect(qr.headers.get('Content-Type')).toContain('image/svg+xml');
    expect(await qr.text()).toContain('<svg');
  });

  it('refuses requests without the key', async () => {
    expect((await get('/')).status).toBe(403);
    expect((await get('/state')).status).toBe(403);
    expect((await get('/qr.svg?key=wrong')).status).toBe(403);
  });

  it('refuses other host names, so a rebinding site cannot read it', async () => {
    expect((await get('/state', { 'X-Bridge-Key': 'k3y', Host: 'evil.test' })).status).toBe(403);
  });

  it('reports state as JSON', async () => {
    const state = await (await get('/state', { 'X-Bridge-Key': 'k3y' })).json();
    expect(state).toMatchObject({ beeper: 'signed-out', relay: 'online', typedCode: 'ABCD EFGH' });
  });

  it('runs the Beeper sign-in and keeps the token', async () => {
    const start = await get('/signin?key=k3y');
    expect(start.status).toBe(302);
    expect(start.headers.get('Location')).toContain(encodeURIComponent(`${base}/callback`));
    expect((await get('/callback?code=abc&state=wrong-state')).status).toBe(400);
    const done = await get('/callback?code=abc&state=expected-state');
    expect(done.status).toBe(302);
    expect(saved.token).toBe('token-for-abc');
  });

  it('accepts a pasted token and the other settings', async () => {
    const post = (path: string, body: unknown) => fetch(base + path, { method: 'POST', headers: { 'X-Bridge-Key': 'k3y', 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    expect((await post('/token', { token: ' pasted ' })).status).toBe(204);
    expect(saved.token).toBe('pasted');
    await post('/start-at-login', { enabled: true });
    expect(saved.startAtLogin).toBe(true);
    await post('/new-code', {});
    expect(saved.newCodes).toBe(1);
  });
});
