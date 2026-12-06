import { CreateStartUpPageContainer, RebuildPageContainer, StartUpPageCreateResult, TextContainerUpgrade } from '@evenrealities/even_hub_sdk';
import type { PageContract } from './pageContract';

interface GlassesBridge {
  createStartUpPageContainer(page: CreateStartUpPageContainer): Promise<StartUpPageCreateResult>;
  rebuildPageContainer(page: RebuildPageContainer): Promise<boolean>;
  textContainerUpgrade?(container: TextContainerUpgrade): Promise<boolean>;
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

/** Only SDK fields may cross the bridge; Object.assign preserves unknown keys. */
function nativePage(page: PageContract): Omit<PageContract, 'pageCount'> {
  return {
    containerTotalNum: page.containerTotalNum,
    textObject: page.textObject,
    listObject: page.listObject,
    ...(page.imageObject ? { imageObject: page.imageObject } : {}),
    ...(page.menuObject ? { menuObject: page.menuObject } : {}),
  };
}

/** Everything about a page except text contents: if equal, contents can be updated in place. */
function layoutKey(page: PageContract): string {
  return JSON.stringify({ ...page, textObject: page.textObject.map(({ content: _content, ...rest }) => rest) });
}

export async function renderGlassesPage(
  bridge: GlassesBridge,
  started: boolean,
  page: PageContract,
  previous?: PageContract,
): Promise<'created' | 'rebuilt' | 'upgraded'> {
  if (!started) {
    const result = await withTimeout(bridge.createStartUpPageContainer(new CreateStartUpPageContainer(nativePage(page))), 'startup');
    if (result === StartUpPageCreateResult.success) return 'created';
    if (result !== StartUpPageCreateResult.invalid) throw new Error(`Glasses startup failed: ${result}`);
  } else if (previous && bridge.textContainerUpgrade && layoutKey(previous) === layoutKey(page)) {
    // Same layout (e.g. a cursor move or composer status): update text flicker-free.
    let upgraded = true;
    for (const [index, text] of page.textObject.entries()) {
      if (text.content === previous.textObject[index]?.content) continue;
      const ok = await withTimeout(bridge.textContainerUpgrade(new TextContainerUpgrade({
        containerID: text.containerID, containerName: text.containerName,
        contentOffset: 0, contentLength: 0, content: text.content,
      })), 'text update').catch(() => false);
      if (!ok) { upgraded = false; break; }
    }
    if (upgraded) return 'upgraded';
  }
  const ok = await withTimeout(bridge.rebuildPageContainer(new RebuildPageContainer(nativePage(page))), 'rebuild');
  if (!ok) throw new Error('Glasses rebuild failed');
  return 'rebuilt';
}
