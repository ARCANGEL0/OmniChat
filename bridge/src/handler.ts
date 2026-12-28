import type { RelayMessage } from '../../src/relay/messages';
import { keepHeaders, type Beeper } from './beeper';

type Request = Extract<RelayMessage, { t: 'req' | 'fetch' }>;
type Response = Extract<RelayMessage, { t: 'res' }>;

interface Options {
  beeper: Beeper;
  fetch?: (url: URL, init: RequestInit) => Promise<globalThis.Response>;
}

const METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
/** The REST API only. OAuth, MCP and the event socket are not the phone's business. */
const BEEPER_PATH = /^\/v1\/(?!ws(?:[/?]|$))[^?#]*(\?[^#]*)?$/;

/** Answers one request from a paired phone. Never throws: failures become error responses. */
export async function handleRequest(message: Request, { beeper, fetch: fetcher = fetch }: Options): Promise<Response> {
  if (!METHODS.has(message.method)) return refuse(message.id);
  if (message.t === 'req') {
    if (!BEEPER_PATH.test(message.path) || message.path.split(/[?#]/)[0].split('/').includes('..')) return refuse(message.id);
    try {
      const { status, headers, body } = await beeper.call(message.method, message.path, withoutAuthorization(message.headers), message.body);
      return { t: 'res', id: message.id, status, headers, body };
    } catch {
      return { t: 'res', id: message.id, status: 503, headers: { 'x-omnichat-error': 'beeper-unreachable' } };
    }
  }

  // A custom speech or AI endpoint the user configured on the phone, called from this computer.
  // Local servers such as Ollama are configured without a scheme; they speak plain HTTP.
  const address = /^[a-z][a-z\d+.-]*:\/\//i.test(message.url) ? message.url : `http://${message.url}`;
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return refuse(message.id);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return refuse(message.id);
  try {
    const response = await fetcher(url, {
      method: message.method,
      headers: message.headers,
      body: message.body && message.method !== 'GET' ? new Uint8Array(message.body) : undefined,
      signal: AbortSignal.timeout(120_000),
    });
    return { t: 'res', id: message.id, status: response.status, headers: keepHeaders(response.headers), body: new Uint8Array(await response.arrayBuffer()) };
  } catch {
    return { t: 'res', id: message.id, status: 502, headers: { 'x-omnichat-error': 'endpoint-unreachable' } };
  }
}

function refuse(id: number): Response {
  return { t: 'res', id, status: 403, headers: { 'x-omnichat-error': 'not-allowed' } };
}

function withoutAuthorization(headers: Record<string, string> = {}): Record<string, string> {
  return Object.fromEntries(Object.entries(headers).filter(([name]) => name.toLowerCase() !== 'authorization'));
}
