import { TextContainerProperty } from '@evenrealities/even_hub_sdk';
import { getTextWidth, measureTextWrap, pxTruncate } from '@evenrealities/pretext';
import { formatMessageText, type BeeperChat, type BeeperMessage } from '../../services/beeperClient';
import { mediaFor, type MediaInfo } from '../../domain/media';
import { glassContent, toGlassGlyphs } from '../glassText';
import { menuFor } from '../menus';
import { pageCount, type GlassesRenderPlan, type PageContract } from '../pageContract';
import { composerParts, unicodeImagePart, type ImagePart } from '../chrome';
import { reactionPart, reactionSummary } from '../reactions';
import { iconFor, iconPart, thumbPart, type BeeperConfig } from '../mediaParts';
import { spinnerFrame } from './LoadingPage';

/*
 * Chat-style conversation page. The container set is fixed so the firmware
 * contract holds on every page: topbar, three bubble/time pairs, composer
 * (8 text containers), plus at most four images (composer mic, optional
 * bitmap title, then media, icons and reaction badges).
 *
 * Bubbles are sized to their text. Received messages sit left with the time
 * after the bubble; sent messages sit right with the time before it.
 */
const CANVAS_W = 576;
const AREA_Y = 42;
const AREA_BOTTOM = 246;
const AREA_H = AREA_BOTTOM - AREA_Y;
const LINE = 27;
const INSET = 5; // paddingLength 4 + borderWidth 1
const SLACK = 4;
const GAP = 6;
const BUB_MAX = 430;
const BUB_MIN = 56;
const WRAP_W = BUB_MAX - INSET * 2 - SLACK;
const TIME_W = 80;
const TIME_GAP = 4;
const MEDIA_LINES = 4;
const MEDIA_H = MEDIA_LINES * LINE;
const MAX_LINES = Math.floor((AREA_H - INSET * 2 - SLACK) / LINE);
const CAPTION_LINES = MAX_LINES - MEDIA_LINES;
const REACTION_H = 28;
const SLOTS = 3;
const IMAGE_LIMIT = 4;
const SPACE_W = getTextWidth(' ') || 5;
/** Leading spaces that clear a 24px icon plus a small gap. */
const ICON_INDENT = ' '.repeat(Math.ceil(30 / SPACE_W));

interface ConversationOptions {
  composer?: string;
  messagePage?: number;
  selectedMessageID?: string;
  now?: string;
  recording?: boolean;
  /** Older history can be loaded from the server. */
  hasOlder?: boolean;
  beeperConfig?: BeeperConfig;
  /** Spinner frame while the first page of messages loads. */
  loading?: number;
}

type UnitKind = 'text' | 'thumb' | 'icon';
interface Unit {
  message: BeeperMessage;
  kind: UnitKind;
  text: string;
  width: number;
  height: number;
  media?: MediaInfo;
  mediaW?: number;
  reactions: boolean;
  borderless?: boolean;
}

const THUMB_KINDS = new Set(['image', 'gif', 'sticker', 'video']);

function timeOf(message: BeeperMessage): string {
  const date = new Date(message.timestamp);
  if (Number.isNaN(date.getTime())) return '';
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

const widest = (text: string): number => Math.max(0, ...measureTextWrap(text, WRAP_W).lineWidths);
const bubbleWidth = (contentWidth: number): number => Math.max(BUB_MIN, Math.min(BUB_MAX, Math.ceil(contentWidth) + INSET * 2 + SLACK));
const bubbleHeight = (lines: number, extra = 0): number => lines * LINE + extra + INSET * 2 + SLACK;

/** Split text into chunks of at most `limit` wrapped lines, preferring word boundaries. */
function splitLines(text: string, limit = MAX_LINES): string[] {
  if (measureTextWrap(text, WRAP_W).lineCount <= limit) return [text];
  const chunks: string[] = [];
  let remaining = text;
  while (remaining) {
    if (measureTextWrap(remaining, WRAP_W).lineCount <= limit) { chunks.push(remaining); break; }
    let low = 1;
    let high = remaining.length;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (measureTextWrap(remaining.slice(0, mid), WRAP_W).lineCount <= limit) low = mid;
      else high = mid - 1;
    }
    const boundary = remaining.slice(0, low).lastIndexOf(' ');
    const at = boundary > low * 0.6 ? boundary + 1 : low;
    chunks.push(remaining.slice(0, at));
    remaining = remaining.slice(at);
  }
  return chunks;
}

/** Keep at most `limit` wrapped lines, ending with an ellipsis when cut. */
function clampLines(text: string, limit: number, width = WRAP_W): string {
  if (measureTextWrap(text, width).lineCount <= limit) return text;
  let low = 0;
  let high = text.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (measureTextWrap(`${text.slice(0, mid)}...`, width).lineCount <= limit) low = mid;
    else high = mid - 1;
  }
  return `${text.slice(0, low).trimEnd()}...`;
}

function mediaSize(media: MediaInfo): { width: number; height: number } {
  const size = media.attachment?.size;
  const aspect = size?.width && size?.height ? size.width / size.height : media.kind === 'sticker' ? 1 : 16 / 9;
  const width = Math.round(Math.max(48, Math.min(288, BUB_MAX - INSET * 2 - SLACK, MEDIA_H * aspect)));
  return { width, height: MEDIA_H };
}

function iconLines(media: MediaInfo, prefix: string): string[] {
  const fit = (text: string) => pxTruncate(text, WRAP_W - SPACE_W * ICON_INDENT.length);
  if (media.kind === 'voice') return [fit(`${prefix}Voice message${media.durationLabel ? ` · ${media.durationLabel}` : ''}`)];
  if (media.kind === 'viewOnce') return [fit(`${prefix}View once message`)];
  if (media.kind === 'audio') return [fit(`${prefix}${toGlassGlyphs(media.attachment?.fileName || 'Audio')}`), media.durationLabel ?? 'Audio'];
  return [fit(`${prefix}${toGlassGlyphs(media.name)}`), `${media.typeLabel}${media.sizeLabel ? ` · ${media.sizeLabel}` : ''}`];
}

function unitsFor(message: BeeperMessage, isGroup: boolean): Unit[] {
  const prefix = isGroup && !message.isSender && message.senderName ? `${toGlassGlyphs(message.senderName)}: ` : '';
  const reactions = reactionSummary(message).length > 0;
  const media = mediaFor(message);

  if (media && THUMB_KINDS.has(media.kind)) {
    const { width: mediaW } = mediaSize(media);
    const caption = clampLines(toGlassGlyphs(`${prefix}${media.caption}`.trim(), true), CAPTION_LINES);
    const captionLines = caption ? measureTextWrap(caption, WRAP_W).lineCount : 0;
    return [{
      message, kind: 'thumb', media, mediaW, reactions, borderless: media.kind === 'sticker' && !caption,
      text: caption ? `${'\n'.repeat(MEDIA_LINES)}${caption}` : ' ',
      width: bubbleWidth(Math.max(mediaW, caption ? widest(caption) : 0)),
      height: bubbleHeight(captionLines, MEDIA_H) + (reactions ? REACTION_H : 0),
    }];
  }
  if (media && iconFor(media)) {
    const lines = iconLines(media, prefix);
    const text = lines.map(line => `${ICON_INDENT}${line}`).join('\n');
    return [{
      message, kind: 'icon', media, reactions, text,
      width: bubbleWidth(Math.max(...lines.map(line => getTextWidth(`${ICON_INDENT}${line}`)))),
      height: bubbleHeight(lines.length) + (reactions ? REACTION_H : 0),
    }];
  }

  const body = formatMessageText(message) || `[${String(message.type ?? 'message').toLowerCase()}]`;
  const chunks = splitLines(toGlassGlyphs(`${prefix}${body}`, true));
  return chunks.map((chunk, index) => {
    const last = index === chunks.length - 1;
    return {
      message, kind: 'text' as const, text: chunk, reactions: reactions && last,
      width: bubbleWidth(widest(chunk)),
      height: bubbleHeight(Math.max(1, measureTextWrap(chunk, WRAP_W).lineCount)) + (reactions && last ? REACTION_H : 0),
    };
  });
}

const imageCost = (unit: Unit): number => (unit.kind === 'text' ? 0 : 1) + (unit.reactions ? 1 : 0);

/** Pack units (oldest first) into pages from the newest end; page 0 is the latest. */
function paginate(units: Unit[], imageBudget: number): Unit[][] {
  const pages: Unit[][] = [];
  let current: Unit[] = [];
  let used = 0;
  let images = 0;
  for (let index = units.length - 1; index >= 0; index--) {
    const unit = units[index];
    const needed = unit.height + (current.length ? GAP : 0);
    const cost = Math.min(imageCost(unit), imageBudget);
    if (current.length && (current.length >= SLOTS || used + needed > AREA_H || images + cost > imageBudget)) {
      pages.push(current);
      current = [];
      used = 0;
      images = 0;
    }
    used += unit.height + (current.length ? GAP : 0);
    images += cost;
    current.unshift(unit);
  }
  if (current.length) pages.push(current);
  return pages;
}

/** Right-align `text` inside a container of `width` using spaces. */
function alignRight(text: string, width: number): string {
  const free = width - 4 - getTextWidth(text);
  return `${' '.repeat(Math.max(0, Math.floor(free / SPACE_W)))}${text}`;
}

const text = (id: number, name: string, x: number, y: number, width: number, height: number, content: string, extra: Partial<ConstructorParameters<typeof TextContainerProperty>[0]> = {}) =>
  new TextContainerProperty({
    containerID: id, containerName: name, xPosition: x, yPosition: y, width, height,
    paddingLength: 2, borderWidth: 0, borderColor: 0, borderRadius: 0, content, isEventCapture: 0, zOrderIndex: id, ...extra,
  });

export function buildConversationRenderPlan(chat: BeeperChat, messages: BeeperMessage[], options: ConversationOptions = {}): GlassesRenderPlan {
  const title = chat.title || 'Conversation';
  const headerPart = unicodeImagePart({ id: 20, name: 'chat-title', text: title, x: 8, y: 4, width: 288, height: 34, fontSize: 20, lineHeight: 26 });
  const composer = composerParts(options.recording);
  const imageBudget = IMAGE_LIMIT - 1 - (headerPart ? 1 : 0);

  const units = messages.flatMap(message => unitsFor(message, chat.type === 'group'));
  const pages = paginate(units, imageBudget);
  const pageTotal = Math.max(1, pages.length);
  const selectedPage = options.selectedMessageID
    ? pages.findIndex(page => page.some(unit => unit.message.id === options.selectedMessageID))
    : -1;
  const pageIndex = Math.max(0, Math.min(selectedPage >= 0 ? selectedPage : options.messagePage ?? 0, pageTotal - 1));
  const visible = pages[pageIndex] ?? [];

  // Newest messages sit just above the composer, like a phone chat.
  const stackHeight = visible.reduce((sum, unit, index) => sum + unit.height + (index ? GAP : 0), 0);
  let y = AREA_BOTTOM - stackHeight;
  const imageParts: ImagePart[] = [...(headerPart ? [headerPart] : []), composer.mic];
  let mediaBudget = imageBudget;
  const slots = Array.from({ length: SLOTS }, (_, index) => {
    const unit = visible[index];
    if (!unit) {
      return [
        text(2 + index * 2, `bub${index}`, 0, AREA_Y, 40, 31, ' '),
        text(3 + index * 2, `time${index}`, 0, AREA_Y, 40, 31, ' '),
      ];
    }
    const mine = Boolean(unit.message.isSender);
    const bx = mine ? CANVAS_W - unit.width - 1 : 0;
    const by = y;
    y += unit.height + GAP;
    const selected = unit.message.id === options.selectedMessageID;
    const time = timeOf(unit.message);
    const marked = selected ? (mine ? `${time} ◀` : `▶ ${time}`) : time;
    const lastLineY = by + unit.height - REACTION_H * (unit.reactions ? 1 : 0) - INSET - LINE - 2;
    const tx = mine ? bx - TIME_GAP - TIME_W : bx + unit.width + TIME_GAP;

    if (unit.media && unit.kind !== 'text' && mediaBudget > 0) {
      mediaBudget -= 1;
      const ix = bx + INSET;
      const iy = by + INSET;
      imageParts.push(unit.kind === 'thumb'
        ? thumbPart(unit.media, 21 + index, `media${index}`, ix, iy, unit.mediaW ?? 160, MEDIA_H, options.beeperConfig)
        : iconPart(iconFor(unit.media)!, 21 + index, `media${index}`, ix, iy + 1));
    }
    if (unit.reactions && mediaBudget > 0) {
      const reaction = reactionPart(unit.message, 25 + index, bx + INSET + 2, by + unit.height - REACTION_H - INSET + 2);
      if (reaction) { mediaBudget -= 1; imageParts.push({ ...reaction, container: Object.assign(reaction.container, { containerName: `react${index}` }), job: { ...reaction.job, containerName: `react${index}` } }); }
    }
    return [
      text(2 + index * 2, `bub${index}`, bx, by, unit.width, unit.height, glassContent(unit.text), {
        paddingLength: 4, borderWidth: unit.borderless ? 0 : 1, borderColor: unit.borderless ? 0 : mine ? 10 : 6, borderRadius: 8,
      }),
      text(3 + index * 2, `time${index}`, Math.max(0, tx), Math.max(AREA_Y, lastLineY), TIME_W, 31,
        glassContent(mine ? alignRight(marked, TIME_W) : marked), { textColor: 3 }),
    ];
  }).flat();
  if (!visible.length) {
    const empty = options.loading === undefined ? 'No messages yet' : `Loading messages   ${spinnerFrame(options.loading)}`;
    slots[0] = text(2, 'bub0', 0, AREA_Y + 70, 576, 40, glassContent(`${' '.repeat(Math.floor((572 - getTextWidth(empty)) / 2 / SPACE_W))}${empty}`));
  }

  const older = options.hasOlder || pageIndex < pageTotal - 1 ? ' ▲' : '';
  const clock = options.now ?? '';
  const titleText = headerPart ? '' : pxTruncate(toGlassGlyphs(title), 420);
  const header = `${titleText}${older}`;
  const headerContent = `${header}${' '.repeat(Math.max(1, Math.floor((560 - getTextWidth(header) - getTextWidth(clock)) / SPACE_W)))}${clock}`;

  const page = {
    textObject: [
      text(1, 'topbar', 4, 2, 568, 36, glassContent(headerPart ? `${' '.repeat(Math.ceil(300 / SPACE_W))}${older}${' '.repeat(Math.max(1, Math.floor((256 - getTextWidth(older) - getTextWidth(clock)) / SPACE_W)))}${clock}` : headerContent)),
      ...slots,
      composer.input(options.composer),
    ],
    listObject: [],
    imageObject: imageParts.map(part => part.container),
    menuObject: menuFor({ name: 'conversation', accountID: chat.accountID, chatID: chat.id }, { archived: chat.isArchived }),
  };
  return { page: { ...page, containerTotalNum: pageCount(page), pageCount: pageTotal }, imageJobs: imageParts.map(part => part.job) };
}

export function buildConversationPage(chat: BeeperChat, messages: BeeperMessage[], options: ConversationOptions = {}): PageContract {
  return buildConversationRenderPlan(chat, messages, options).page;
}
