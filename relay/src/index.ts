export { Room } from './room';

const ROOM_PATH = /^\/v1\/rooms\/([0-9a-f]{32})$/;

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/health') return new Response('ok');
    if (url.pathname === '/get') return Response.redirect(env.BRIDGE_DOWNLOAD_URL, 302);

    const room = ROOM_PATH.exec(url.pathname);
    if (!room) return new Response('Not found', { status: 404 });
    const role = url.searchParams.get('role');
    if (role !== 'host' && role !== 'phone') return new Response('Unknown role', { status: 400 });
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
    return env.ROOMS.getByName(room[1]).fetch(request);
  },
} satisfies ExportedHandler<Env>;
