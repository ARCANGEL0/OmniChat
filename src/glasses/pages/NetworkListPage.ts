import { toNetwork } from '../../domain/networks';
import type { BeeperAccount } from '../../services/beeperClient';
import { glassLabel } from '../glassText';
import { menuFor } from '../menus';
import type { PageContract } from '../pageContract';
import { buildTextListPage } from '../textList';

export const networkLabel = (account: BeeperAccount): string => glassLabel(toNetwork(account).label, 'Account');

export function buildNetworkListPage(accounts: BeeperAccount[], cursor = 0): PageContract {
  return buildTextListPage({
    name: 'network', title: 'OmniChat', subtitle: 'Choose an account',
    labels: accounts.map(networkLabel), cursor, emptyLabel: 'No connected accounts',
    menu: menuFor({ name: 'networks' }),
  });
}
