import { TextContainerProperty } from '@evenrealities/even_hub_sdk';
import { measureTextWrap, pxTruncate } from '@evenrealities/pretext';
import { formatMessageText, type BeeperChat, type BeeperMessage } from '../../services/beeperClient';
import { glassContent, toGlassGlyphs } from '../glassText';
import { menuFor } from '../menus';
import { pageCount, type GlassesRenderPlan, type PageContract } from '../pageContract';
import { unicodeImagePart, voiceFooterPart } from '../chrome';
import { reactionPart, reactionSummary } from '../reactions';
import { attachmentPart } from '../attachments';

/*
 * Conversation layout that renders reliably on real G2
 * hardware: a fixed set of 8 text containers on every page (topbar, three
 * bubble/time slot pairs, input), unused slots kept as borderless placeholders,
 * paddingLength 2, z-order equal to the container ID, input captures events.
 */
const TIME_W = 124;
const BUB_W = 574 - TIME_W - 4;
const WRAP_W = BUB_W - 14;
const LINE_H = 30;
const RESERVE = 8;
const GAP = 6;
const AREA_Y = 44;
const AREA_H = 200; // y 44..244, input bar below
const MAX_LINES = Math.floor((AREA_H - RESERVE) / LINE_H);
const SLOTS = 3;

interface ConversationOptions {
  composer?: string;
  messagePage?: number;
  selectedMessageID?: string;
  now?: string;
  recording?: boolean;
  voiceLevels?: number[];
}
interface Unit {
  message: BeeperMessage;
  text: string;
  lines: number;
}

function timeOf(message: BeeperMessage): string {
  const date = new Date(message.timestamp);
  if (Number.isNaN(date.getTime())) return ' ';
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function splitLines(text: string): string[] {
  const lineCount = measureTextWrap(text, WRAP_W).lineCount;
  if (lineCount <= MAX_LINES) return [text];
  const chunks: string[] = [];
  let remaining = text;
  let chunksRemaining = Math.ceil(lineCount / MAX_LINES);
  while (remaining) {
    if (measureTextWrap(remaining, WRAP_W).lineCount <= MAX_LINES) {
      chunks.push(remaining);
      break;
    }
    // Balance chunks instead of leaving a tiny orphan on the newest page.
    const target = Math.max(1, Math.ceil(remaining.length / chunksRemaining));
    let low = 1;
    let high = target;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (measureTextWrap(remaining.slice(0, mid), WRAP_W).lineCount <= MAX_LINES) low = mid;
      else high = mid - 1;
    }
    const wordBoundary = remaining.slice(0, low).lastIndexOf(' ');
    const splitAt = wordBoundary > low * 0.6 ? wordBoundary + 1 : low;
    chunks.push(remaining.slice(0, splitAt));
    remaining = remaining.slice(splitAt);
    chunksRemaining = Math.max(1, chunksRemaining - 1);
  }
  return chunks;
}

/** Pack units (oldest first) into pages from the newest end; page 0 is the latest. */
function paginate(units: Unit[]): Unit[][] {
  const pages: Unit[][] = [];
  let current: Unit[] = [];
  let used = 0;
  for (let index = units.length - 1; index >= 0; index--) {
    const unit = units[index];
    const height = unit.lines * LINE_H + RESERVE;
    const needed = height + (current.length ? GAP : 0);
    if (current.length && (current.length >= SLOTS || used + needed > AREA_H)) {
      pages.push(current);
      current = [];
      used = 0;
    }
    current.unshift(unit);
    used += height + (current.length > 1 ? GAP : 0);
  }
  if (current.length) pages.push(current);
  return pages;
}

const mk = (id: number, name: string, x: number, w: number, y: number, h: number, content: string, border: number, bright: number, capture = false, highlight = false) =>
  new TextContainerProperty({
    containerID: id, containerName: name, xPosition: x, yPosition: y, width: w, height: h, paddingLength: 2,
    borderWidth: border, borderColor: highlight ? 12 : border ? 3 : 0, borderRadius: border ? 6 : 0,
    content, textColor: bright, isEventCapture: capture ? 1 : 0, zOrderIndex: id,
  });

export function buildConversationRenderPlan(chat: BeeperChat, messages: BeeperMessage[], options: ConversationOptions = {}): GlassesRenderPlan {
  const isGroup = chat.type === 'group';
  const units: Unit[] = messages.flatMap(message => {
    const body = formatMessageText(message) || `[${String(message.type ?? 'message').toLowerCase()}]`;
    const prefixed = isGroup && !message.isSender && message.senderName ? `${message.senderName}: ${body}` : body;
    return splitLines(toGlassGlyphs(prefixed)).map(text => ({ message, text, lines: Math.max(1, measureTextWrap(text, WRAP_W).lineCount) }));
  });
  const pages = paginate(units);
  const pageCountValue = Math.max(1, pages.length);
  const selectedPage = options.selectedMessageID
    ? pages.findIndex(units => units.some(unit => unit.message.id === options.selectedMessageID))
    : -1;
  const pageIndex = Math.max(0, Math.min(selectedPage >= 0 ? selectedPage : options.messagePage ?? 0, pageCountValue - 1));
  const visible = pages[pageIndex] ?? [];

  let y = AREA_Y;
  const slots = Array.from({ length: SLOTS }, (_, index) => {
    const unit = visible[index];
    if (!unit) return { bubble: ' ', time: ' ', y: AREA_Y, h: 40, timeY: AREA_Y, th: 40, bx: 0, tx: 0, show: false, selected: false, message: undefined };
    const h = unit.lines * LINE_H + RESERVE + (reactionSummary(unit.message).length ? 28 : 0);
    const th = LINE_H + RESERVE;
    const mine = !!unit.message.isSender;
    const slot = {
      bubble: unit.text, time: timeOf(unit.message), y, h, th, timeY: y + Math.max(0, Math.round((h - th) / 2)),
      // Incoming left / outgoing right, using two fixed slot positions.
      bx: mine ? TIME_W + 4 : 0, tx: mine ? 0 : 574 - TIME_W, show: true,
      selected: unit.message.id === options.selectedMessageID,
      message: unit.message,
    };
    y += h + GAP;
    return slot;
  });
  if (!visible.length) {
    slots[0] = { ...slots[0], bubble: 'No messages yet', show: true, bx: 0, h: LINE_H + RESERVE };
  }

  const progressLength = pageCountValue > 1 ? Math.max(1, Math.round(((pageIndex + 1) / pageCountValue) * 8)) : 0;
  const progress = progressLength ? `  ${'━'.repeat(progressLength)}${'─'.repeat(8 - progressLength)}` : '';
  const headerPart = unicodeImagePart({ id: 20, name: 'chat-title', text: chat.title || 'Conversation', x: 8, y: 4, width: 288, height: 34, fontSize: 20, lineHeight: 26 });
  const footerPart = voiceFooterPart(options.voiceLevels, options.recording);
  const parts = [...(headerPart ? [headerPart] : []), footerPart];
  const selectedSlot = slots.find(slot => slot.selected && slot.message);
  const reaction = selectedSlot?.message ? reactionPart(selectedSlot.message, 25, selectedSlot.bx + 8, selectedSlot.y + selectedSlot.h - 30) : null;
  if (reaction) parts.push(reaction);
  const attachment = selectedSlot?.message ? attachmentPart(selectedSlot.message, 26, selectedSlot.bx + BUB_W - 32, selectedSlot.y + Math.max(4, Math.round((selectedSlot.h - 24) / 2))) : null;
  if (attachment) parts.push(attachment);
  const title = headerPart ? '' : pxTruncate(chat.title || 'Conversation', 300);
  const header = `${title.padEnd(44, ' ')}${options.now ?? ''}`;
  const page = {
    textObject: [
      new TextContainerProperty({
        containerID: 1, containerName: 'topbar', xPosition: 1, yPosition: 2, width: 574, height: 38, paddingLength: 2,
        borderWidth: 0, borderColor: 0, borderRadius: 0, content: glassContent(header),
        isEventCapture: 0, zOrderIndex: 1,
      }),
      ...slots.flatMap((slot, index) => [
        mk(2 + index * 2, `bub${index}`, slot.bx, BUB_W, slot.y, slot.h, slot.bubble, slot.show ? 1 : 0, slot.selected ? 4 : 2, false, slot.selected),
        mk(3 + index * 2, `time${index}`, slot.tx, TIME_W, slot.timeY, slot.th, slot.time, 0, 1),
      ]),
      mk(11, 'input', 2, 572, 250, 36, glassContent(pxTruncate(`${options.composer || 'Tap to listen'}${progress}`, 340)), 1, 3, true),
    ],
    listObject: [],
    imageObject: parts.map(part => part.container),
    menuObject: menuFor({ name: 'conversation', accountID: chat.accountID, chatID: chat.id }, { archived: chat.isArchived }),
  };
  page.textObject[page.textObject.length - 1].borderColor = 8;
  page.textObject[page.textObject.length - 1].borderRadius = 0;
  return { page: { ...page, containerTotalNum: pageCount(page), pageCount: pageCountValue }, imageJobs: parts.map(part => part.job) };
}

export function buildConversationPage(chat: BeeperChat, messages: BeeperMessage[], options: ConversationOptions = {}): PageContract {
  return buildConversationRenderPlan(chat, messages, options).page;
}
