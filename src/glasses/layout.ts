import { MAX_LIST_LABEL, MAX_TEXT_CONTENT, utf8Length } from './glassText';
import type { PageContract } from './pageContract';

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
    if ((container.xPosition ?? 0) + (container.width ?? 0) > 576 || (container.yPosition ?? 0) + (container.height ?? 0) > 288) throw new Error('Container exceeds the G2 canvas');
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
