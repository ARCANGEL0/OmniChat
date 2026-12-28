import QRCode from 'qrcode';
import type { BeeperStatus } from '../../src/relay/messages';
import type { LinkState } from './link';
import { pageHtml } from './pageHtml';
import type { SignIn } from './signin';

export interface PageState {
  beeper: BeeperStatus;
  relay: LinkState;
  phones: number;
  typedCode: string;
  startAtLogin: boolean;
}

export interface PageActions {
  state(): Promise<PageState>;
  qrText(): string;
  startSignIn(redirectUri: string): Promise<SignIn>;
  saveToken(token: string, clientId?: string): void;
  setStartAtLogin(enabled: boolean): void;
  newPairingCode(): void;
}

export const PAGE_PORT = 23380;

/**
 * The Bridge's own page, on 127.0.0.1 only. It shows the pairing code, so every route
 * needs the per-install key and a loopback Host header: other sites in the browser can
 * neither read it directly nor through DNS rebinding.
 * Returns undefined when the port is taken, normally by a Bridge that is already running.
 */
export function startPage(key: string, actions: PageActions, port = PAGE_PORT): { url: string; stop(): void } | undefined {
  let pending: SignIn | undefined;
  let server: ReturnType<typeof Bun.serve>;
  const origin = () => `http://127.0.0.1:${server.port}`;

  try {
    server = Bun.serve({
      hostname: '127.0.0.1',
      port,
      async fetch(request) {
        const url = new URL(request.url);
        const host = request.headers.get('Host');
        if (host !== `127.0.0.1:${server.port}` && host !== `localhost:${server.port}`) return new Response('Forbidden', { status: 403 });

        // Beeper sends the browser back here; the OAuth state stands in for the key.
        if (url.pathname === '/callback') {
          if (!pending || url.searchParams.get('state') !== pending.state) return text('This sign-in link has expired. Start again from the Bridge page.', 400);
          const signIn = pending;
          pending = undefined;
          try {
            const { token, clientId } = await signIn.finish(url.searchParams.get('code') ?? '');
            actions.saveToken(token, clientId);
          } catch {
            return text('Beeper did not finish the sign-in. Go back to the Bridge page and try again, or paste an access token instead.', 502);
          }
          return Response.redirect(`/?key=${key}`, 302);
        }

        if ((url.searchParams.get('key') ?? request.headers.get('X-Bridge-Key')) !== key) return new Response('Forbidden', { status: 403 });

        if (request.method === 'GET') {
          switch (url.pathname) {
            case '/': return new Response(pageHtml(key), { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
            case '/state': return Response.json(await actions.state(), { headers: { 'Cache-Control': 'no-store' } });
            case '/qr.svg': return new Response(await QRCode.toString(actions.qrText(), { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }), { headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' } });
            case '/signin':
              try {
                pending = await actions.startSignIn(`${origin()}/callback`);
                return Response.redirect(pending.url, 302);
              } catch {
                return text('Could not reach Beeper Desktop. Make sure it is open and Settings → Integrations → Allow connections is on.', 502);
              }
          }
        }

        if (request.method === 'POST') {
          const body = (await request.json().catch(() => ({}))) as { token?: string; enabled?: boolean };
          switch (url.pathname) {
            case '/token':
              if (!body.token?.trim()) return new Response('Missing token', { status: 400 });
              actions.saveToken(body.token.trim());
              return new Response(null, { status: 204 });
            case '/start-at-login':
              actions.setStartAtLogin(Boolean(body.enabled));
              return new Response(null, { status: 204 });
            case '/new-code':
              actions.newPairingCode();
              return new Response(null, { status: 204 });
          }
        }
        return new Response('Not found', { status: 404 });
      },
    });
  } catch {
    return undefined;
  }
  return { url: `${origin()}/?key=${key}`, stop: () => server.stop(true) };
}

function text(message: string, status: number): Response {
  return new Response(message, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
