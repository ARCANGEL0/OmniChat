import { describe, expect, it } from 'vitest';
import { reduceNavigation, restoreRoute, type Route } from '../src/state/navigation';
import { parsePersistedRoute, serializeRoute } from '../src/state/persistence';

describe('network-first navigation', () => {
  it('changes app and opens only the selected account active chats', () => {
    const start: Route = { name: 'conversation', accountID: 'whatsapp-personal', chatID: 'one' };
    const networks = reduceNavigation(start, { type: 'changeApp' });
    expect(networks).toEqual({ name: 'networks' });
    expect(reduceNavigation(networks, { type: 'selectAccount', accountID: 'whatsapp-work' }))
      .toEqual({ name: 'chats', accountID: 'whatsapp-work', archived: false });
  });

  it('switches active and archived workspaces and returns to the owning filter', () => {
    const active: Route = { name: 'chats', accountID: 'discord-main', archived: false };
    const archived = reduceNavigation(active, { type: 'showArchived', archived: true });
    expect(archived).toEqual({ name: 'chats', accountID: 'discord-main', archived: true });
    const conversation = reduceNavigation(archived, { type: 'openChat', chatID: 'chat-1' });
    expect(conversation).toEqual({ name: 'conversation', accountID: 'discord-main', chatID: 'chat-1' });
    expect(reduceNavigation(conversation, { type: 'back', archived: true })).toEqual(archived);
  });

  it('rejects restored routes for missing accounts and malformed data', () => {
    const valid = new Set(['whatsapp-one', 'whatsapp-two']);
    expect(restoreRoute({ name: 'chats', accountID: 'whatsapp-one', archived: true }, valid))
      .toEqual({ name: 'chats', accountID: 'whatsapp-one', archived: true });
    expect(restoreRoute({ name: 'chats', accountID: 'deleted', archived: false }, valid))
      .toEqual({ name: 'networks' });
    expect(restoreRoute(null, valid)).toEqual({ name: 'networks' });
  });

  it('round-trips valid persistence and rejects invalid JSON', () => {
    const route: Route = { name: 'conversation', accountID: 'signal-main', chatID: 'abc' };
    expect(parsePersistedRoute(serializeRoute(route), new Set(['signal-main']))).toEqual(route);
    expect(parsePersistedRoute('{bad json', new Set(['signal-main']))).toEqual({ name: 'networks' });
  });
});
