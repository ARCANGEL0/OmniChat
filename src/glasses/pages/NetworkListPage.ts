import { TextContainerProperty } from '@evenrealities/even_hub_sdk';
import { toNetwork } from '../../domain/networks';
import type { BeeperAccount } from '../../services/beeperClient';
import { glassContent, glassLabel } from '../glassText';
import { menuFor } from '../menus';
import { pageCount, type GlassesRenderPlan, type PageContract } from '../pageContract';
import { appIconPart, networkDisplayName, networkIconPart } from '../networkVisuals';
import type { ImagePart } from '../chrome';

export const networkLabel = (account: BeeperAccount): string => glassLabel(toNetwork(account).label, 'Account');
export const networkOriginalLabel = (account: BeeperAccount): string => toNetwork(account).label || 'Account';

export function buildNetworkListRenderPlan(accounts: BeeperAccount[], cursor = 0, now = ''): GlassesRenderPlan {
  const selected = Math.max(0, Math.min(cursor, Math.max(0, accounts.length - 1)));
  const current = accounts[selected];
  const parts: ImagePart[] = [appIconPart()];
  if (accounts[selected - 1]) parts.push(networkIconPart(accounts[selected - 1], 20, 'network-left', 112, 88, 48));
  if (current) parts.push(networkIconPart(current, 22, 'network-center', 240, 64, 96));
  if (accounts[selected + 1]) parts.push(networkIconPart(accounts[selected + 1], 21, 'network-right', 416, 88, 48));
  const duplicates = current && accounts.filter(account => networkDisplayName(account) === networkDisplayName(current)).length > 1;
  const name = current ? networkDisplayName(current) : 'No connected accounts';
  const identity = duplicates && current ? `\n${current.user.fullName || current.user.username || 'Account'}` : '';
  const page = {
    textObject: [
      new TextContainerProperty({ containerID: 1, containerName: 'omni-head', xPosition: 40, yPosition: 4, width: 400, height: 36, content: 'OmniChat', textColor: 4, zOrderIndex: 1 }),
      new TextContainerProperty({ containerID: 2, containerName: 'clock', xPosition: 470, yPosition: 4, width: 104, height: 36, content: now || ' ', textColor: 3, zOrderIndex: 2 }),
      new TextContainerProperty({ containerID: 3, containerName: 'carousel-input', xPosition: 0, yPosition: 44, width: 576, height: 244, content: ' ', isEventCapture: 1, zOrderIndex: 3 }),
      new TextContainerProperty({ containerID: 4, containerName: 'network-name', xPosition: 160, yPosition: 180, width: 256, height: 52, content: glassContent(`${name}${identity}`), textColor: 4, zOrderIndex: 4 }),
    ],
    listObject: [],
    imageObject: parts.map(part => part.container),
    menuObject: menuFor({ name: 'networks' }),
  };
  return { page: { ...page, containerTotalNum: pageCount(page) }, imageJobs: parts.map(part => part.job) };
}

export function buildNetworkListPage(accounts: BeeperAccount[], cursor = 0): PageContract {
  return buildNetworkListRenderPlan(accounts, cursor).page;
}
