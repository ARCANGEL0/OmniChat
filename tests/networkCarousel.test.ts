import { describe, expect, it } from 'vitest';
import { buildNetworkListRenderPlan } from '../src/glasses/pages/NetworkListPage';
import { networkDisplayName, officialIconPath } from '../src/glasses/networkVisuals';
import { BRAND_ICON_PATHS } from '../src/glasses/brandIcons';
import { assertPageContract } from '../src/glasses/layout';
import type { BeeperAccount } from '../src/services/beeperClient';

const account = (accountID: string, network?: string, bridgeType?: string): BeeperAccount => ({
  accountID, network, status: 'connected', user: { id: accountID, fullName: 'Personal' },
  ...(bridgeType ? { bridge: { id: bridgeType, provider: 'local', type: bridgeType } } : {}),
});

describe('PlayStation-style network carousel', () => {
  it('shows a large center logo, smaller neighbors, and only the network name', () => {
    const plan = buildNetworkListRenderPlan([
      account('wa', 'WhatsApp'), account('tg', 'Telegram'), account('dc', 'Discord'),
    ], 1, '12:34');
    assertPageContract(plan.page);
    const center = plan.page.imageObject?.find(item => item.containerName === 'network-center');
    const left = plan.page.imageObject?.find(item => item.containerName === 'network-left');
    expect(center?.width).toBe(96);
    expect(center?.height).toBe(96);
    expect(left?.width).toBe(48);
    expect((plan.page.imageObject ?? []).length).toBeLessThanOrEqual(4);
    expect(plan.page.textObject.some(item => item.content === 'Telegram')).toBe(true);
    expect(plan.page.textObject.some(item => item.content?.includes('OmniChat'))).toBe(true);
    expect(plan.page.textObject.some(item => item.content === '12:34')).toBe(true);
  });

  it('normalizes bridge names without truncated network labels', () => {
    expect(networkDisplayName(account('tg', 'Telegram'))).toBe('Telegram');
    expect(networkDisplayName(account('dc', undefined, 'discordgo'))).toBe('Discord');
    expect(networkDisplayName(account('wa', undefined, 'local-whatsapp'))).toBe('WhatsApp');
    expect(officialIconPath('Telegram')).toBe(BRAND_ICON_PATHS.Telegram);
  });
});
