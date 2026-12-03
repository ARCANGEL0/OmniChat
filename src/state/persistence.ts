import { restoreRoute, type Route } from './navigation';

export const ROUTE_STORAGE_KEY = 'omnichat-route';
export type StorageReader = (key: string) => Promise<string>;
export type StorageWriter = (key: string, value: string) => Promise<unknown>;

export function serializeRoute(route: Route): string {
  return JSON.stringify(route);
}

export function parsePersistedRoute(raw: string, validAccountIDs: ReadonlySet<string>): Route {
  try {
    return restoreRoute(JSON.parse(raw), validAccountIDs);
  } catch {
    return { name: 'networks' };
  }
}

export async function loadPersistedRoute(
  read: StorageReader,
  validAccountIDs: ReadonlySet<string>,
): Promise<Route> {
  try {
    const raw = await read(ROUTE_STORAGE_KEY);
    return raw ? parsePersistedRoute(raw, validAccountIDs) : { name: 'networks' };
  } catch {
    return { name: 'networks' };
  }
}

export async function savePersistedRoute(write: StorageWriter, route: Route): Promise<void> {
  await write(ROUTE_STORAGE_KEY, serializeRoute(route));
}
