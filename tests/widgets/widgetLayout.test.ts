import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const widgetDir = join(process.cwd(), 'public/widget');

describe('Widget layout.json', () => {
  const layout = JSON.parse(readFileSync(join(widgetDir, 'layout.json'), 'utf8'));

  it('has card and expanded views', () => {
    expect(layout.card).toBeDefined();
    expect(layout.expanded).toBeDefined();
  });

  it('card view stays within 352x288 canvas', () => {
    const { card } = layout;
    for (const container of [...card.textObject, ...card.imageObject]) {
      expect(container.xPosition + container.width).toBeLessThanOrEqual(352);
      expect(container.yPosition + container.height).toBeLessThanOrEqual(288);
    }
  });

  it('expanded view stays within 576x288 canvas', () => {
    const { expanded } = layout;
    for (const container of [...expanded.textObject, ...expanded.imageObject]) {
      expect(container.xPosition + container.width).toBeLessThanOrEqual(576);
      expect(container.yPosition + container.height).toBeLessThanOrEqual(288);
    }
  });

  it('has exactly one event-capture container per view', () => {
    for (const view of ['card', 'expanded'] as const) {
      const containers = [...layout[view].textObject, ...layout[view].imageObject];
      const captureCount = containers.filter(c => c.isEventCapture === 1).length;
      expect(captureCount).toBe(1);
    }
  });

  it('has unique container IDs and names per view', () => {
    for (const view of ['card', 'expanded'] as const) {
      const containers = [...layout[view].textObject, ...layout[view].imageObject];
      const ids = new Set(containers.map(c => c.containerID));
      const names = new Set(containers.map(c => c.containerName));
      expect(ids.size).toBe(containers.length);
      expect(names.size).toBe(containers.length);
    }
  });

  it('has ≤ 8 text containers per view', () => {
    for (const view of ['card', 'expanded'] as const) {
      expect(layout[view].textObject.length).toBeLessThanOrEqual(8);
    }
  });

  it('has ≤ 4 image containers per view', () => {
    for (const view of ['card', 'expanded'] as const) {
      expect(layout[view].imageObject.length).toBeLessThanOrEqual(4);
    }
  });

  it('containerTotalNum matches text + image count', () => {
    for (const view of ['card', 'expanded'] as const) {
      const { textObject, imageObject } = layout[view];
      expect(layout[view].containerTotalNum).toBe(textObject.length + imageObject.length);
    }
  });
});
