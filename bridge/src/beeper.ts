import type { BeeperStatus } from '../../src/relay/messages';

export interface BeeperResponse {
  status: number;
  headers: Record<string, string>;
  body: Uint8Array;
}

/** Talks to Beeper Desktop on this computer. Only the Bridge holds the token. */
export class Beeper {
  constructor(readonly baseUrl: string, private readonly token: () => string | undefined) {}

  async call(method: string, path: string, headers: Record<string, string> = {}, body?: Uint8Array): Promise<BeeperResponse> {
    const response = await fetch(this.baseUrl + path, {
      method,
      headers: { ...headers, Authorization: `Bearer ${this.token() ?? ''}` },
      body: body && method !== 'GET' && method !== 'HEAD' ? body : undefined,
      signal: AbortSignal.timeout(60_000),
    });
    return { status: response.status, headers: keepHeaders(response.headers), body: new Uint8Array(await response.arrayBuffer()) };
  }

  async status(): Promise<BeeperStatus> {
    if (!this.token()) return 'signed-out';
    try {
      const response = await fetch(`${this.baseUrl}/v1/info`, { headers: { Authorization: `Bearer ${this.token()}` }, signal: AbortSignal.timeout(5_000) });
      if (response.status === 401 || response.status === 403) return 'signed-out';
      return response.ok ? 'ok' : 'unreachable';
    } catch {
      return 'unreachable';
    }
  }

  /** Live events from Beeper Desktop until the returned function is called. Reconnects on its own. */
  events(onEvent: (event: string) => void): () => void {
    let ws: WebSocket | undefined;
    let stopped = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const connect = () => {
      const url = `${this.baseUrl.replace(/^http/, 'ws')}/v1/ws?access_token=${encodeURIComponent(this.token() ?? '')}`;
      ws = new WebSocket(url);
      ws.addEventListener('open', () => ws?.send(JSON.stringify({ type: 'subscribe', chatIDs: ['*'] })));
      ws.addEventListener('message', event => typeof event.data === 'string' && onEvent(event.data));
      ws.addEventListener('close', () => {
        if (!stopped) retry = setTimeout(connect, 3_000);
      });
    };
    connect();
    return () => {
      stopped = true;
      clearTimeout(retry);
      ws?.close();
    };
  }
}

/** The phone needs the body and its type, not cookies or hop-by-hop headers. */
export function keepHeaders(headers: Headers): Record<string, string> {
  const kept: Record<string, string> = {};
  for (const name of ['content-type', 'retry-after']) {
    const value = headers.get(name);
    if (value) kept[name] = value;
  }
  return kept;
}
