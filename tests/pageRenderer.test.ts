import { describe, expect, it, vi } from 'vitest';
import { renderGlassesPage } from '../src/glasses/pageRenderer';
import { StartUpPageCreateResult } from '@evenrealities/even_hub_sdk';
import { buildNetworkListPage } from '../src/glasses/pages/NetworkListPage';

const page = buildNetworkListPage([]);

describe('renderGlassesPage', () => {
  it('creates the initial page once', async () => {
    const bridge = {
      createStartUpPageContainer: vi.fn().mockResolvedValue(StartUpPageCreateResult.success),
      rebuildPageContainer: vi.fn(),
    };
    expect(await renderGlassesPage(bridge, false, page)).toBe('created');
    expect(bridge.rebuildPageContainer).not.toHaveBeenCalled();
  });

  it('rebuilds when a remount finds an existing startup page', async () => {
    const bridge = {
      createStartUpPageContainer: vi.fn().mockResolvedValue(StartUpPageCreateResult.invalid),
      rebuildPageContainer: vi.fn().mockResolvedValue(true),
    };
    expect(await renderGlassesPage(bridge, false, page)).toBe('rebuilt');
    expect(bridge.rebuildPageContainer).toHaveBeenCalledOnce();
  });

  it('uses rebuilds after startup and rejects native failure', async () => {
    const bridge = {
      createStartUpPageContainer: vi.fn(),
      rebuildPageContainer: vi.fn().mockResolvedValue(false),
    };
    await expect(renderGlassesPage(bridge, true, page)).rejects.toThrow('Glasses rebuild failed');
    expect(bridge.createStartUpPageContainer).not.toHaveBeenCalled();
  });
});
