import { createDemoBeeper } from '../demo/demoBeeper';
import { ASSET_TYPES, demoData } from '../demo/demoData';
import { RELAY_ORIGIN } from '../relay/origin';
import type { BeeperTransport } from './beeperTransport';
import photo from '../demo/assets/photo.jpg?url';
import city from '../demo/assets/city.jpg?url';
import dance from '../demo/assets/dance.gif?url';
import sticker from '../demo/assets/sticker.png?url';
import poster from '../demo/assets/poster.jpg?url';
import voice from '../demo/assets/voice.ogg?url';

/** Only the small files ship with the app; the rest of the demo's attachments show as unavailable. */
const BUNDLED: Record<string, string> = { 'photo.jpg': photo, 'city.jpg': city, 'dance.gif': dance, 'sticker.png': sticker, 'poster.jpg': poster, 'voice.ogg': voice };

/** The demo's pretend server root. Nothing is fetched from it; the transport answers everything. */
export const DEMO_BASE_URL = `${RELAY_ORIGIN}/demo`;

export interface DemoTransport extends BeeperTransport {
  /** Answers the demo's speech and rewrite endpoints, so voice replies work without a provider. */
  fetchRemote(url: string, init?: RequestInit): Promise<Response>;
}

/** "Try the demo": a whole Beeper account set in memory, for people without a Bridge yet, and for review. */
export function createDemoTransport(): DemoTransport {
  const beeper = createDemoBeeper(demoData(), async source => {
    const name = source.startsWith('mxc://fixture/') ? source.slice('mxc://fixture/'.length) : '';
    if (name === 'view-once') return 'refused';
    if (!BUNDLED[name]) return undefined;
    return { type: ASSET_TYPES[name], bytes: new Uint8Array(await (await fetch(BUNDLED[name])).arrayBuffer()) };
  });

  async function request(path: string, init: RequestInit = {}): Promise<Response> {
    const method = (init.method ?? 'GET').toUpperCase();
    const body = init.body != null && method !== 'GET' ? await new Request(RELAY_ORIGIN, { method, body: init.body }).text() : '';
    const answer = await beeper(method, path, body);
    const content = typeof answer.body === 'string' ? answer.body : new Uint8Array(answer.body);
    return new Response(answer.status === 204 ? null : content, { status: answer.status, headers: { 'Content-Type': answer.type } });
  }

  return {
    request,
    fetchRemote: (url, init) => (url.startsWith(`${DEMO_BASE_URL}/`) ? request(url.slice(DEMO_BASE_URL.length), init) : fetch(url, init)),
  };
}
