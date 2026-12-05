import { MenuContainerProperty, TextContainerProperty } from '@evenrealities/even_hub_sdk';
import { pxTruncate } from '@evenrealities/pretext';
import { glassContent, toGlassGlyphs } from './glassText';
import { pageCount, type PageContract } from './pageContract';

/** Rows that fit the 240px list body at the firmware's ~27px line height. */
export const VISIBLE_ROWS = 7;

export interface TextListOptions {
  /** Unique 1-16 character prefix for container names. */
  name: string;
  title: string;
  subtitle: string;
  labels: string[];
  cursor: number;
  emptyLabel: string;
  menu?: MenuContainerProperty;
  /** Optional framed dialog geometry instead of the full-width list. */
  dialog?: boolean;
}

export const clampCursor = (cursor: number, count: number): number => Math.max(0, Math.min(cursor, Math.max(0, count - 1)));

/**
 * A selectable list drawn as plain text with a ">" cursor: swipe moves the
 * cursor, tap selects it. This is the rendering that works on real G2
 * hardware; native list containers are avoided because the firmware rejects
 * some list pages the simulator accepts.
 */
export function buildTextListPage(options: TextListOptions): PageContract {
  const count = options.labels.length;
  const cursor = clampCursor(options.cursor, count);
  const start = Math.max(0, Math.min(cursor - Math.floor(VISIBLE_ROWS / 2), count - VISIBLE_ROWS));
  const rows = count
    ? options.labels.slice(start, start + VISIBLE_ROWS).map((label, offset) => {
        const line = pxTruncate(toGlassGlyphs(label).replace(/\s+/g, ' ').trim() || 'Untitled', options.dialog ? 330 : 520);
        return `${start + offset === cursor ? '>' : ' '} ${line}`;
      })
    : [`  ${options.emptyLabel}`];
  const position = count > 1 ? `  ${cursor + 1}/${count}` : '';
  const page = {
    textObject: [
      new TextContainerProperty({
        containerID: 1, containerName: `${options.name}-head`,
        ...(options.dialog
          ? { xPosition: 80, yPosition: 28, width: 416, height: 72, borderWidth: 1, borderColor: 8, borderRadius: 8, paddingLength: 8 }
          : { xPosition: 8, yPosition: 4, width: 560, height: 42 }),
        content: glassContent(`${options.title}${position}\n${options.subtitle}`), textColor: 4, zOrderIndex: 1,
      }),
      new TextContainerProperty({
        containerID: 2, containerName: `${options.name}-list`,
        ...(options.dialog
          ? { xPosition: 96, yPosition: 112, width: 384, height: 132, borderWidth: 1, borderColor: 8, borderRadius: 8, paddingLength: 6 }
          : { xPosition: 0, yPosition: 48, width: 576, height: 240, paddingLength: 4 }),
        content: glassContent(rows.join('\n')), textColor: 4, isEventCapture: 1, zOrderIndex: 2,
      }),
    ],
    listObject: [],
    ...(options.menu ? { menuObject: options.menu } : {}),
  };
  return { ...page, containerTotalNum: pageCount(page) };
}
