import { describe, expect, it } from 'vitest';
import { toNetwork } from '../src/domain/networks';
import type { BeeperAccount } from '../src/services/beeperClient';

const account = (accountID: string, overrides: Partial<BeeperAccount> = {}): BeeperAccount => ({
  accountID,
  user: { id: `${accountID}-user` },
  ...overrides,
});

describe('toNetwork', () => {
  it('uses official account metadata without collapsing duplicate protocols', () => {
    const first = toNetwork(account('local-whatsapp_one', {
      network: 'WhatsApp',
      bridge: { id: 'local-whatsapp', provider: 'local', type: 'whatsapp' },
      status: 'connected',
      capabilities: { voiceNotes: true },
      user: { id: 'one', fullName: 'Personal' },
    }));
    const second = toNetwork(account('local-whatsapp_two', {
      network: 'WhatsApp',
      bridge: { id: 'local-whatsapp', provider: 'local', type: 'whatsapp' },
      status: 'connecting',
      user: { id: 'two', fullName: 'Work' },
    }));

    expect(first).toMatchObject({
      accountID: 'local-whatsapp_one',
      label: 'WhatsApp · Personal',
      protocol: 'whatsapp',
      status: 'connected',
      unreadCount: 0,
      accountLabel: 'Personal',
      capabilities: { voiceNotes: true },
    });
    expect(second.accountID).toBe('local-whatsapp_two');
    expect(second.label).toBe('WhatsApp · Work');
    expect(second.accountID).not.toBe(first.accountID);
  });

  it('provides generic metadata for older or unknown accounts', () => {
    expect(toNetwork(account('mystery-account'))).toMatchObject({
      accountID: 'mystery-account',
      label: 'Connected account',
      protocol: 'unknown',
      status: 'unknown',
      unreadCount: 0,
    });
  });
});
