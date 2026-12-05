import { CreateStartUpPageContainer, RebuildPageContainer, StartUpPageCreateResult } from '@evenrealities/even_hub_sdk';
import type { PageContract } from './pageContract';

interface GlassesBridge {
  createStartUpPageContainer(page: CreateStartUpPageContainer): Promise<StartUpPageCreateResult>;
  rebuildPageContainer(page: RebuildPageContainer): Promise<boolean>;
}

/** BLE calls can hang on hardware; never let one block the render queue. */
export const NATIVE_CALL_TIMEOUT_MS = 8000;

function withTimeout<T>(operation: Promise<T>, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Glasses ${label} timed out`)), NATIVE_CALL_TIMEOUT_MS);
  });
  return Promise.race([operation, timeout]).finally(() => clearTimeout(timer));
}

export async function renderGlassesPage(bridge: GlassesBridge, started: boolean, page: PageContract): Promise<'created' | 'rebuilt'> {
  if (!started) {
    const result = await withTimeout(bridge.createStartUpPageContainer(new CreateStartUpPageContainer(page)), 'startup');
    if (result === StartUpPageCreateResult.success) return 'created';
    if (result !== StartUpPageCreateResult.invalid) throw new Error(`Glasses startup failed: ${result}`);
  }
  const ok = await withTimeout(bridge.rebuildPageContainer(new RebuildPageContainer(page)), 'rebuild');
  if (!ok) throw new Error('Glasses rebuild failed');
  return 'rebuilt';
}
