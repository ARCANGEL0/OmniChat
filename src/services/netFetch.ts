import { AI_PROVIDERS } from './ai/providers';
import { SPEECH_PROVIDERS } from './speech/providers';

export type RemoteFetch = (url: string, init?: RequestInit) => Promise<Response>;

let remote: RemoteFetch | undefined;

/** Set while the app is paired with a Bridge (or in the demo); cleared on disconnect. */
export function setRemoteFetch(fetcher: RemoteFetch | undefined): void {
  remote = fetcher;
}

/** The preset providers' origins. They are whitelisted in app.json, so the app calls them itself. */
export const PROVIDER_ORIGINS = [...new Set(
  [...SPEECH_PROVIDERS, ...AI_PROVIDERS]
    .map(provider => provider.baseUrl)
    .filter(url => url.startsWith('https://'))
    .map(url => new URL(url).origin),
)];

/**
 * Speech and AI requests. Preset providers are called directly. Any other endpoint, such as a
 * custom server or Ollama on the computer, goes through the Bridge when the app is paired with
 * one, because the store build may only call the origins listed in app.json.
 */
export function netFetch(url: string, init?: RequestInit): Promise<Response> {
  if (remote && !PROVIDER_ORIGINS.includes(originOf(url))) return remote(url, init);
  return fetch(url, init);
}

function originOf(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return '';
  }
}
