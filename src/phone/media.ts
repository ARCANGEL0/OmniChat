import { useEffect, useState } from 'react';
import { resolveBeeperAssetUrl } from '../glasses/messageMedia';

export type BeeperConfig = { baseUrl: string; token: string } | null | undefined;

/** Only web and blob URLs may become links or media sources; never javascript: and friends. */
export function safeHref(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return ['http:', 'https:', 'blob:'].includes(url.protocol) ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

/** An attachment or avatar source resolved through the server's authenticated serve route. */
export function assetUrl(raw: string | undefined, config: BeeperConfig): string | undefined {
  if (!raw || !config?.baseUrl) return undefined;
  return safeHref(resolveBeeperAssetUrl(raw, config.baseUrl));
}

const objectUrls = new Map<string, Promise<string | undefined>>();

/** Download once per session with the token (same origin only) and hand back a blob: URL. */
export function fetchObjectUrl(url: string, config: BeeperConfig): Promise<string | undefined> {
  const cached = objectUrls.get(url);
  if (cached) return cached;
  const sameOrigin = config ? new URL(url).origin === new URL(config.baseUrl).origin : false;
  const pending = fetch(url, { headers: sameOrigin && config ? { Authorization: `Bearer ${config.token}` } : {} })
    .then(async response => response.ok ? URL.createObjectURL(await response.blob()) : undefined)
    .catch(() => undefined);
  objectUrls.set(url, pending);
  void pending.then(value => { if (!value) objectUrls.delete(url); });
  return pending;
}

export type MediaLoad = { status: 'idle' | 'loading' | 'ready' | 'failed'; url?: string };

/** Load one asset as a blob: URL; `enabled` false keeps it untouched (view-once, offscreen). */
export function useObjectUrl(raw: string | undefined, config: BeeperConfig, enabled = true): MediaLoad {
  const source = enabled ? assetUrl(raw, config) : undefined;
  const [state, setState] = useState<MediaLoad>({ status: source ? 'loading' : 'idle' });
  useEffect(() => {
    if (!source) { setState({ status: 'idle' }); return; }
    let cancelled = false;
    setState(previous => previous.status === 'ready' ? previous : { status: 'loading' });
    void fetchObjectUrl(source, config).then(url => {
      if (!cancelled) setState(url ? { status: 'ready', url } : { status: 'failed' });
    });
    return () => { cancelled = true; };
    // config identity changes on every App render; the URL and token are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, config?.token]);
  return state;
}
