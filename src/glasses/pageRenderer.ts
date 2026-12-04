import { CreateStartUpPageContainer, RebuildPageContainer, StartUpPageCreateResult } from '@evenrealities/even_hub_sdk';
import type { PageContract } from './pageContract';

interface GlassesBridge {
  createStartUpPageContainer(page: CreateStartUpPageContainer): Promise<StartUpPageCreateResult>;
  rebuildPageContainer(page: RebuildPageContainer): Promise<boolean>;
}

export async function renderGlassesPage(bridge: GlassesBridge, started: boolean, page: PageContract): Promise<'created' | 'rebuilt'> {
  if (!started) {
    const result = await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(page));
    if (result === StartUpPageCreateResult.success) return 'created';
    if (result !== StartUpPageCreateResult.invalid) throw new Error(`Glasses startup failed: ${result}`);
  }
  const ok = await bridge.rebuildPageContainer(new RebuildPageContainer(page));
  if (!ok) throw new Error('Glasses rebuild failed');
  return 'rebuilt';
}
