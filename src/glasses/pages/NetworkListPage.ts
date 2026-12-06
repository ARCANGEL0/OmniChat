import { toNetwork } from '../../domain/networks';
import type { BeeperAccount } from '../../services/beeperClient';
import { glassLabel } from '../glassText';
import { menuFor } from '../menus';
import type { GlassesRenderPlan, PageContract } from '../pageContract';
import { buildTextListRenderPlan } from '../textList';

export const networkLabel = (account: BeeperAccount): string => glassLabel(toNetwork(account).label, 'Account');
export const networkOriginalLabel = (account: BeeperAccount): string => toNetwork(account).label || 'Account';

export function buildNetworkListRenderPlan(accounts: BeeperAccount[], cursor = 0): GlassesRenderPlan {
  return buildTextListRenderPlan({
    name: 'network', title: 'OmniChat', subtitle: 'Choose an account',
    labels: accounts.map(networkOriginalLabel), cursor, emptyLabel: 'No connected accounts',
    menu: menuFor({ name: 'networks' }),
  });
}

export function buildNetworkListPage(accounts: BeeperAccount[], cursor = 0): PageContract {
  return buildNetworkListRenderPlan(accounts, cursor).page;
}
