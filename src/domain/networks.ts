import type { BeeperAccount } from '../services/beeperClient';

export interface NetworkDestination {
  accountID: string;
  label: string;
  protocol: string;
  status: string;
  unreadCount: number;
  accountLabel?: string;
  capabilities?: Record<string, unknown>;
}

export function toNetwork(account: BeeperAccount): NetworkDestination {
  const accountLabel = account.user.fullName?.trim() || account.user.username?.trim() || undefined;
  const baseLabel = account.network?.trim() || account.bridge?.type?.trim() || 'Connected account';
  const protocol = account.bridge?.type?.trim().toLowerCase()
    || account.network?.trim().toLowerCase()
    || 'unknown';

  return {
    accountID: account.accountID,
    label: accountLabel ? `${baseLabel} · ${accountLabel}` : baseLabel,
    protocol,
    status: account.status || 'unknown',
    unreadCount: 0,
    ...(accountLabel ? { accountLabel } : {}),
    ...(account.capabilities ? { capabilities: account.capabilities } : {}),
  };
}
