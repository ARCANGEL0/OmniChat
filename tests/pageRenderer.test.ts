import { describe, expect, it, vi } from 'vitest';
import { renderGlassesPage } from '../src/glasses/pageRenderer';
import { StartUpPageCreateResult } from '@evenrealities/even_hub_sdk';
import { buildNetworkListPage } from '../src/glasses/pages/NetworkListPage';
import { buildTranscriptReviewPage } from '../src/glasses/pages/TranscriptReviewPage';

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

  it('strips internal pagination metadata from native rebuild payloads', async () => {
    const bridge = {
      createStartUpPageContainer: vi.fn(),
      rebuildPageContainer: vi.fn().mockResolvedValue(true),
    };
    const transcript = buildTranscriptReviewPage('Short transcript');
    expect(transcript.pageCount).toBe(1);
    await renderGlassesPage(bridge, true, transcript);
    const payload = bridge.rebuildPageContainer.mock.calls[0][0].toJson();
    expect(payload).not.toHaveProperty('pageCount');
    expect(payload.containerTotalNum).toBe(2);
    expect(payload.textObject).toHaveLength(2);
  });

  it('whitelists native fields when a render plan carries image jobs', async () => {
    const bridge = { createStartUpPageContainer: vi.fn(), rebuildPageContainer: vi.fn().mockResolvedValue(true) };
    const renderPlan = { ...page, imageJobs: [{ containerID: 20, cacheKey: 'internal' }] };
    await renderGlassesPage(bridge, true, renderPlan);
    const payload = bridge.rebuildPageContainer.mock.calls[0][0].toJson();
    expect(payload).not.toHaveProperty('imageJobs');
    expect(payload).not.toHaveProperty('pageCount');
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
