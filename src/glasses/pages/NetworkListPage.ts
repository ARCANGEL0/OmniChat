import { ListContainerProperty, ListItemContainerProperty, TextContainerProperty } from '@evenrealities/even_hub_sdk';
import { toNetwork } from '../../domain/networks';
import type { BeeperAccount } from '../../services/beeperClient';
import { glassLabel } from '../glassText';
import { menuFor } from '../menus';
import { pageCount, type PageContract } from '../pageContract';

export function buildNetworkListPage(accounts: BeeperAccount[]): PageContract {
  const labels = accounts.length ? accounts.slice(0, 20).map(account => glassLabel(toNetwork(account).label, 'Account')) : ['No connected accounts'];
  const page = {
    textObject: [new TextContainerProperty({
      containerID: 1, containerName: 'network-head', xPosition: 8, yPosition: 4, width: 560, height: 42,
      content: 'OmniChat\nChoose an account', textColor: 4, zOrderIndex: 1,
    })],
    listObject: [new ListContainerProperty({
      containerID: 2, containerName: 'network-list', xPosition: 0, yPosition: 48, width: 576, height: 240,
      isEventCapture: 1, zOrderIndex: 2,
      itemContainer: new ListItemContainerProperty({ itemCount: labels.length, itemWidth: 0, isItemSelectBorderEn: 1, itemName: labels }),
    })],
    menuObject: menuFor({ name: 'networks' }),
  };
  return { ...page, containerTotalNum: pageCount(page) };
}
