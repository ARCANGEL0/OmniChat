const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Requested-With',
  'Access-Control-Max-Age': '86400',
};

function cors(response) {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(CORS_HEADERS)) headers.set(key, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export function createRelay(env) {
  return async function handle(request) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
    let targets;
    try {
      targets = JSON.parse(env.ALLOWED_TARGETS || '[]');
      if (!Array.isArray(targets) || targets.some(value => typeof value !== 'string')) throw new Error();
    } catch {
      return cors(new Response('Relay target configuration is invalid', { status: 500 }));
    }
    if (!env.RELAY_TOKEN || request.headers.get('Authorization') !== `Bearer ${env.RELAY_TOKEN}`) {
      return cors(new Response('Unauthorized', { status: 401 }));
    }
    const url = new URL(request.url);
    const match = url.pathname.match(/^\/proxy\/([^/]+)(\/.*)$/);
    if (!match) return cors(new Response('Not found', { status: 404 }));
    let targetOrigin;
    try { targetOrigin = decodeURIComponent(match[1]); } catch {
      return cors(new Response('Invalid target', { status: 400 }));
    }
    let parsed;
    try { parsed = new URL(targetOrigin); } catch {
      return cors(new Response('Invalid target', { status: 400 }));
    }
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== '/') {
      return cors(new Response('Invalid target', { status: 400 }));
    }
    if (!targets.includes(parsed.origin)) return cors(new Response('Target is not allowlisted', { status: 403 }));
    const upstream = `${parsed.origin}${match[2]}${url.search}`;
    const headers = new Headers(request.headers);
    for (const name of ['host', 'content-length', 'connection', 'cf-connecting-ip', 'cf-ipcountry', 'cf-ray', 'x-forwarded-proto']) headers.delete(name);
    const response = await fetch(upstream, {
      method: request.method,
      headers,
      body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
      redirect: 'manual',
    });
    return cors(response);
  };
}

export default {
  fetch(request, env) {
    return createRelay(env)(request);
  },
};
