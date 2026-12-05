import '@testing-library/jest-dom/vitest';
import { render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StartUpPageCreateResult } from '@evenrealities/even_hub_sdk';
import { appStore } from '../src/state/appStore';

let createCalls = 0;
let rebuildCalls = 0;
const bridge = {
  createStartUpPageContainer: vi.fn(() => { createCalls += 1; return Promise.resolve(StartUpPageCreateResult.success); }),
  rebuildPageContainer: vi.fn(() => { rebuildCalls += 1; return Promise.resolve(true); }),
  onEvenHubEvent: vi.fn(() => vi.fn()),
  audioControl: vi.fn().mockResolvedValue(true),
};
let resolveBridge!: (value: typeof bridge) => void;

vi.mock('@evenrealities/even_hub_sdk', async importOriginal => {
  const actual = await importOriginal<typeof import('@evenrealities/even_hub_sdk')>();
  return {
    ...actual,
    waitForEvenAppBridge: vi.fn(() => new Promise(resolve => { resolveBridge = resolve; })),
  };
});

import { GlassesUI } from '../src/glasses/GlassesUI';

describe('glasses native bridge readiness', () => {
  beforeEach(() => {
    createCalls = 0;
    rebuildCalls = 0;
    appStore.reset();
    bridge.createStartUpPageContainer.mockClear();
    bridge.rebuildPageContainer.mockClear();
  });
  afterEach(() => appStore.reset());

  it('creates the initial page after a deferred bridge becomes ready', async () => {
    render(<GlassesUI beeperConfig={null} />);
    expect(bridge.createStartUpPageContainer).not.toHaveBeenCalled();
    resolveBridge(bridge);
    await new Promise(resolve => setTimeout(resolve, 100));
    expect(createCalls).toBe(1);
  });

  it('rebuilds when navigation changes after the bridge is ready', async () => {
    render(<GlassesUI beeperConfig={null} />);
    resolveBridge(bridge);
    await new Promise(resolve => setTimeout(resolve, 100));
    expect(createCalls).toBe(1);
    appStore.navigate({ type: 'selectAccount', accountID: 'discord-main' });
    await waitFor(() => expect(rebuildCalls).toBeGreaterThan(0));
  });
});
