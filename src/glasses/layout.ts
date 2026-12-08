import { MAX_LIST_LABEL, MAX_TEXT_CONTENT, utf8Length } from './glassText';
import type { PageContract } from './pageContract';

/** Clamp every container to the physical canvas before it reaches the firmware. */
export function clampPageToCanvas(page: PageContract): PageContract {
  const clamp = <T extends { xPosition?: number; yPosition?: number; width?: number; height?: number; containerName?: string }>(container: T): T => {
    const x = Math.max(0, Math.min(Number.isFinite(container.xPosition) ? container.xPosition ?? 0 : 0, 576));
    const y = Math.max(0, Math.min(Number.isFinite(container.yPosition) ? container.yPosition ?? 0 : 0, 288));
    const width = Math.max(0, Math.min(Number.isFinite(container.width) ? container.width ?? 0 : 0, 576 - x));
    const height = Math.max(0, Math.min(Number.isFinite(container.height) ? container.height ?? 0 : 0, 288 - y));
    if (x !== container.xPosition || y !== container.yPosition || width !== container.width || height !== container.height) {
      console.warn('[OmniChat] clamped container', container.containerName);
    }
    return Object.assign(Object.create(Object.getPrototypeOf(container)), container, { xPosition: x, yPosition: y, width, height });
  };
  return {
    ...page,
    textObject: page.textObject.map(clamp),
    listObject: page.listObject.map(clamp),
    ...(page.imageObject ? { imageObject: page.imageObject.map(clamp) } : {}),
  };
}

/**
 * Validate a page against the G2 firmware contract. The simulator accepts
 * pages the real glasses reject (and a rejected rebuild leaves the glasses
 * frozen on the previous page), so every hardware limit is enforced here.
 */
export function assertPageContract(page: PageContract): void {
  const containers = [...page.textObject, ...page.listObject, ...(page.imageObject ?? [])];
  if (containers.length !== page.containerTotalNum || containers.length > 12) throw new Error('Invalid container count');
  if (page.textObject.length + page.listObject.length > 8) throw new Error('More than 8 text/list containers');
  if (containers.filter(container => 'isEventCapture' in container && container.isEventCapture === 1).length !== 1) throw new Error('Page needs exactly one event-capture container');
  const ids = new Set(containers.map(container => container.containerID));
  const names = new Set(containers.map(container => container.containerName));
  const z = new Set(containers.map(container => container.zOrderIndex));
  if (ids.size !== containers.length || names.size !== containers.length || z.size !== containers.length) throw new Error('Container IDs, names, and z-order values must be unique');
  for (const container of containers) {
    // Protobuf omits zero values on hardware: a 0 z-order arrives as "unset",
    // which breaks the all-or-nothing z-order rule and rejects the page.
    if (!Number.isInteger(container.zOrderIndex) || (container.zOrderIndex ?? 0) < 1) throw new Error('z-order must be a positive integer');
    if (!container.containerName || container.containerName.length > 16) throw new Error('Container name must be 1-16 characters');
    if ((container.xPosition ?? 0) + (container.width ?? 0) > 576 || (container.yPosition ?? 0) + (container.height ?? 0) > 288) {
      throw new Error(`Container ${container.containerName} exceeds the G2 canvas`);
    }
  }
  for (const text of page.textObject) {
    const length = utf8Length(text.content ?? '');
    if (length < 1 || length > MAX_TEXT_CONTENT) throw new Error(`Text content must be 1-${MAX_TEXT_CONTENT} bytes`);
  }
  for (const list of page.listObject) {
    const items = list.itemContainer?.itemName ?? [];
    if (items.length < 1 || items.length > 20 || list.itemContainer?.itemCount !== items.length) throw new Error('List must have 1-20 items matching itemCount');
    if (items.some(item => !item || utf8Length(item) > MAX_LIST_LABEL)) throw new Error(`List labels must be 1-${MAX_LIST_LABEL} bytes`);
  }
  if (page.menuObject && !(page.menuObject.menuItems?.length)) throw new Error('Menu must have items or be omitted');
}
