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

  /**
   * Beeper's live events (`message.upserted`, `chat.deleted`, ...) until the returned function is
   * called. Reconnects on its own. `onLive` turns true once Beeper confirms the subscription and
   * false whenever the socket closes, so the phone knows when it has to poll instead.
   */
  events(onEvent: (event: string) => void, onLive: (live: boolean) => void = () => {}): () => void {
    let ws: WebSocket | undefined;
    let stopped = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const connect = () => {
      ws = new WebSocket(`${this.baseUrl.replace(/^http/, 'ws')}/v1/ws`, { headers: { Authorization: `Bearer ${this.token() ?? ''}` } });
      ws.addEventListener('open', () => ws?.send(JSON.stringify({ type: 'subscriptions.set', requestID: 'omnichat', chatIDs: ['*'] })));
      ws.addEventListener('message', event => {
        if (typeof event.data !== 'string') return;
        const type = eventType(event.data);
        if (type === 'subscriptions.updated') onLive(true);
        else if (type?.endsWith('.upserted') || type?.endsWith('.deleted')) onEvent(event.data);
      });
      ws.addEventListener('close', () => {
        if (stopped) return;
        onLive(false);
        retry = setTimeout(connect, 3_000);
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

/** The `type` of a message from Beeper's socket, or undefined if it isn't one. */
function eventType(data: string): string | undefined {
  try {
    const type = JSON.parse(data)?.type;
    return typeof type === 'string' ? type : undefined;
  } catch {
    return undefined;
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
