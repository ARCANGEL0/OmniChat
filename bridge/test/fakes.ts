import type { ServerWebSocket } from 'bun';
import { parseControl, readEnvelope, writeEnvelope, type PeerRole } from '../../src/relay/wire';

/** Just enough of the relay to test the Bridge: one room, token check, frame forwarding. */
export function fakeRelay(token: string) {
  type Socket = ServerWebSocket<{ id: number; role: PeerRole; authed: boolean }>;
  const sockets = new Set<Socket>();
  let nextId = 1;
  const server = Bun.serve<{ id: number; role: PeerRole; authed: boolean }>({
    port: 0,
    fetch(request, server) {
      const role = new URL(request.url).searchParams.get('role') as PeerRole;
      return server.upgrade(request, { data: { id: nextId++, role, authed: false } }) ? undefined : new Response('no', { status: 400 });
    },
    websocket: {
      open: ws => void sockets.add(ws),
      close(ws) {
        sockets.delete(ws);
        if (ws.data.authed) for (const other of sockets) if (other.data.authed && other.data.role !== ws.data.role) other.send(JSON.stringify({ type: 'left', peer: ws.data.id }));
      },
      message(ws, message) {
        if (!ws.data.authed) {
          const control = typeof message === 'string' ? parseControl(message) : undefined;
          if (control?.type !== 'auth' || control.token !== token) return ws.close(1008, 'unauthorized');
          ws.data.authed = true;
          const others = [...sockets].filter(other => other.data.authed && other.data.role !== ws.data.role);
          ws.send(JSON.stringify({ type: 'ready', you: ws.data.id, peers: others.map(o => ({ id: o.data.id, role: o.data.role })) }));
          for (const other of others) other.send(JSON.stringify({ type: 'joined', peer: { id: ws.data.id, role: ws.data.role } }));
          return;
        }
        if (typeof message === 'string') return;
        const { peer, frame } = readEnvelope(new Uint8Array(message));
        const target = [...sockets].find(other => other.data.authed && (ws.data.role === 'phone' ? other.data.role === 'host' : other.data.id === peer));
        target?.send(writeEnvelope(ws.data.id, frame));
      },
    },
  });
  return { origin: `http://127.0.0.1:${server.port}`, stop: () => server.stop(true) };
}

/** A Beeper Desktop that knows one token and one account, and pushes one event per subscription. */
export function fakeBeeper(token: string) {
  const requests: { method: string; path: string; auth: string | null; body: string }[] = [];
  const sockets = new Set<ServerWebSocket<undefined>>();
  const server = Bun.serve({
    port: 0,
    async fetch(request, server) {
      const url = new URL(request.url);
      if (url.pathname === '/v1/ws') {
        return request.headers.get('Authorization') === `Bearer ${token}` && server.upgrade(request, { data: undefined }) ? undefined : new Response('no', { status: 401 });
      }
      requests.push({ method: request.method, path: url.pathname + url.search, auth: request.headers.get('Authorization'), body: await request.text() });
      const origin = `http://127.0.0.1:${server.port}`;
      if (url.pathname === '/.well-known/oauth-authorization-server') {
        return Response.json({ authorization_endpoint: `${origin}/oauth/authorize`, token_endpoint: `${origin}/oauth/token`, registration_endpoint: `${origin}/oauth/register` });
      }
      if (url.pathname === '/oauth/register') return Response.json({ client_id: 'registered-client' }, { status: 201 });
      if (url.pathname === '/oauth/token') {
        const form = new URLSearchParams(requests.at(-1)!.body);
        return form.get('code') === 'good-code' && form.get('code_verifier') ? Response.json({ access_token: token }) : new Response('{"error":"invalid_grant"}', { status: 400 });
      }
      // Like the real Beeper Desktop: /v1/info is public, the rest needs the token.
      if (url.pathname === '/v1/info') return Response.json({ app: { name: 'Beeper Desktop' } });
      if (request.headers.get('Authorization') !== `Bearer ${token}`) return new Response('{"error":"unauthorized"}', { status: 401 });
      if (url.pathname === '/v1/accounts') return Response.json([{ accountID: 'whatsapp', network: 'WhatsApp' }]);
      return new Response('{"error":"not found"}', { status: 404 });
    },
    websocket: {
      open(ws) {
        sockets.add(ws);
        ws.send(JSON.stringify({ type: 'ready', version: 1, chatIDs: [] }));
      },
      close: ws => void sockets.delete(ws),
      message(ws, message) {
        const command = typeof message === 'string' ? JSON.parse(message) : {};
        if (command.type !== 'subscriptions.set') return;
        ws.send(JSON.stringify({ type: 'subscriptions.updated', requestID: command.requestID, chatIDs: command.chatIDs }));
        ws.send(JSON.stringify({ type: 'message.upserted', seq: 1, ts: Date.now(), chatID: 'c1', ids: ['m1'] }));
      },
    },
  });
  return {
    url: `http://127.0.0.1:${server.port}`,
    requests,
    /** Closes every live-event socket, as when Beeper Desktop quits. */
    dropEvents: () => sockets.forEach(ws => ws.close()),
    stop: () => server.stop(true),
  };
}
