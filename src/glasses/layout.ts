import type { PageContract } from './pageContract';

export function assertPageContract(page: PageContract): void {
  const containers = [...page.textObject, ...page.listObject, ...(page.imageObject ?? [])];
  if (containers.length !== page.containerTotalNum || containers.length > 12) throw new Error('Invalid container count');
  if (containers.filter(container => 'isEventCapture' in container && container.isEventCapture === 1).length !== 1) throw new Error('Page needs exactly one event-capture container');
  const ids = new Set(containers.map(container => container.containerID));
  const names = new Set(containers.map(container => container.containerName));
  const z = new Set(containers.map(container => container.zOrderIndex));
  if (ids.size !== containers.length || names.size !== containers.length || z.size !== containers.length) throw new Error('Container IDs, names, and z-order values must be unique');
  for (const container of containers) {
    if ((container.containerName?.length ?? 0) > 16) throw new Error('Container name exceeds 16 characters');
    if ((container.xPosition ?? 0) + (container.width ?? 0) > 576 || (container.yPosition ?? 0) + (container.height ?? 0) > 288) throw new Error('Container exceeds the G2 canvas');
  }
}
