/** How the app reaches Beeper Desktop: straight over HTTP, through the relay and Bridge, or the built-in demo. */
export interface BeeperTransport {
  /** `path` is everything after the server root, like `/v1/chats?limit=20`. */
  request(path: string, init?: RequestInit): Promise<Response>;
  /** Beeper's live events, for transports that carry them. */
  onEvent?(listener: (event: BeeperLiveEvent) => void): () => void;
}

/** One event from Beeper Desktop's live socket; OmniChat only reads which chat changed. */
export interface BeeperLiveEvent {
  type: 'chat.upserted' | 'chat.deleted' | 'message.upserted' | 'message.deleted';
  chatID: string;
  ids?: string[];
  /** For message.upserted, usually the messages themselves, so they can show before a reload. */
  entries?: unknown[];
}

export interface BeeperEndpoint {
  baseUrl: string;
  token: string;
  transport?: BeeperTransport;
}

/**
 * With a transport, the request goes through it and the Bridge adds the token on the computer.
 * Without one, the token is only sent to the Beeper server's own origin, never to a third-party URL.
 */
export function beeperFetch(config: BeeperEndpoint, url: string, init: RequestInit = {}, fetchImpl: typeof fetch = fetch): Promise<Response> {
  const root = config.baseUrl.replace(/\/v1\/?$/, '').replace(/\/$/, '');
  if (config.transport && url.startsWith(`${root}/`)) return config.transport.request(url.slice(root.length), init);
  const sameOrigin = new URL(url, globalThis.location?.href).origin === new URL(root).origin;
  if (!sameOrigin || config.transport) return fetchImpl(url, init);
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${config.token}`);
  return fetchImpl(url, { ...init, headers });
}
