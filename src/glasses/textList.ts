import { MenuContainerProperty, TextContainerProperty } from '@evenrealities/even_hub_sdk';
import { pxTruncate } from '@evenrealities/pretext';
import { glassContent, toGlassGlyphs } from './glassText';
import { needsUnicodeRaster } from './unicodeText';
import { unicodeImagePart, type ImagePart } from './chrome';
import { pageCount, type GlassesRenderPlan, type PageContract } from './pageContract';
import { chatVisualPart } from './chatVisuals';
import type { BeeperAccount, BeeperChat } from '../services/beeperClient';
import { appIconPart, networkIconPart } from './networkVisuals';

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
  visualChats?: BeeperChat[];
  beeperConfig?: { baseUrl: string; token: string } | null;
  now?: string;
  account?: BeeperAccount;
}

export const clampCursor = (cursor: number, count: number): number => Math.max(0, Math.min(cursor, Math.max(0, count - 1)));

/**
 * Text cursor list with cached Unicode title slices. Cursor changes never
 * alter image signatures, so selection remains a flicker-free text update.
 */
export function buildTextListRenderPlan(options: TextListOptions): GlassesRenderPlan {
  const count = options.labels.length;
  const cursor = clampCursor(options.cursor, count);
  const start = Math.max(0, Math.min(cursor - Math.floor(VISIBLE_ROWS / 2), count - VISIBLE_ROWS));
  const visible = options.labels.slice(start, start + VISIBLE_ROWS);
  const visual = options.visualChats?.slice(start, start + VISIBLE_ROWS);
  const hasUnicode = !options.dialog && (Boolean(visual) || visible.some(needsUnicodeRaster));
  const rows = count
    ? visible.map((label, offset) => {
        const line = hasUnicode ? '' : pxTruncate(toGlassGlyphs(label).replace(/\s+/g, ' ').trim() || 'Untitled', options.dialog ? 330 : 480);
        if (hasUnicode) return ' ';
        return `${start + offset === cursor ? '▶' : ' '} ${line}`;
      })
    : [`  ${options.emptyLabel}`];
  const position = count > 1 ? `  ${cursor + 1}/${count}` : '';
  const parts: ImagePart[] = [];

  if (visual) {
    [visual.slice(0, 4), visual.slice(4)].forEach((slice, index) => {
      if (!slice.length) return;
      parts.push(chatVisualPart({
        id: 20 + index, name: `${options.name}-vis${index}`, chats: slice,
        x: 0, y: 48 + index * 120, width: 288, height: 120, config: options.beeperConfig,
      }));
    });
  } else if (hasUnicode) {
    [visible.slice(0, 4), visible.slice(4)].forEach((slice, index) => {
      if (!slice.length) return;
      const part = unicodeImagePart({
        id: 20 + index, name: `${options.name}-uni${index}`, text: slice.join('\n'),
        x: 64, y: 48 + index * 120, width: 288, height: 120, fontSize: 22, lineHeight: 28,
      });
      if (part) parts.push(part);
    });
  }
  const headerText = `${options.title}\n${options.subtitle}`;
  const chatHeader = options.name === 'chat' && !options.dialog;
  const headerPart = !chatHeader && !options.dialog ? unicodeImagePart({
    id: 22, name: `${options.name}-headimg`, text: headerText,
    x: 8, y: 4, width: 288, height: 42, fontSize: 18, lineHeight: 20,
  }) : null;
  if (chatHeader) parts.push(options.account ? networkIconPart(options.account, 23, 'omni-icon', 8, 6, 24) : appIconPart());
  else if (headerPart) parts.push(headerPart);

  const page = {
    textObject: [
      new TextContainerProperty({
        containerID: 1, containerName: `${options.name}-head`,
        ...(options.dialog
          ? { xPosition: 80, yPosition: 28, width: 416, height: 72, borderWidth: 1, borderColor: 8, borderRadius: 8, paddingLength: 8 }
          : { xPosition: chatHeader ? 40 : 8, yPosition: 4, width: chatHeader ? 400 : 560, height: 42, borderWidth: 0, borderColor: 0, borderRadius: 0, paddingLength: 2 }),
        content: chatHeader ? glassContent(options.title) : headerPart ? glassContent(position || ' ') : glassContent(`${options.title}${position}\n${options.subtitle}`), textColor: 4, zOrderIndex: 1,
      }),
      ...(chatHeader ? [new TextContainerProperty({
        containerID: 3, containerName: 'clock', xPosition: 470, yPosition: 4, width: 104, height: 36,
        content: options.now || ' ', textColor: 3, zOrderIndex: 3,
      })] : []),
      ...(visual ? [new TextContainerProperty({
        containerID: 4, containerName: 'chat-cursor', xPosition: 0, yPosition: 48, width: 20, height: 240,
        content: Array.from({ length: Math.max(1, visible.length) }, (_, index) => index === cursor - start ? '▶' : ' ').join('\n'),
        textColor: 4, isEventCapture: 0, zOrderIndex: 24,
      })] : []),
      new TextContainerProperty({
        containerID: 2, containerName: `${options.name}-list`,
        ...(options.dialog
          ? { xPosition: 96, yPosition: 112, width: 384, height: 132, borderWidth: 1, borderColor: 8, borderRadius: 8, paddingLength: 6 }
          : { xPosition: 0, yPosition: 48, width: 576, height: 240, paddingLength: 4 }),
        content: glassContent(rows.join('\n')), textColor: 4, isEventCapture: 1, zOrderIndex: 2,
      }),
    ],
    listObject: [],
    ...(parts.length ? { imageObject: parts.map(part => part.container) } : {}),
    ...(options.menu ? { menuObject: options.menu } : {}),
  };
  return { page: { ...page, containerTotalNum: pageCount(page) }, imageJobs: parts.map(part => part.job) };
}

/** Compatibility wrapper for tests and callers that only need native fields. */
export function buildTextListPage(options: TextListOptions): PageContract {
  return buildTextListRenderPlan(options).page;
}
