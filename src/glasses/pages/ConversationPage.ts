import { TextContainerProperty } from '@evenrealities/even_hub_sdk';
import { measureTextWrap, pxTruncate } from '@evenrealities/pretext';
import { formatMessageText, type BeeperChat, type BeeperMessage } from '../../services/beeperClient';
import { glassContent } from '../glassText';
import { menuFor } from '../menus';
import { pageCount, type PageContract } from '../pageContract';

interface ConversationOptions {
  composer?: string;
  messagePage?: number;
}
interface MessageUnit {
  message: BeeperMessage;
  content: string;
}

const INNER_WIDTH = 336;
const MAX_LINES = 3;

export function buildConversationPage(chat: BeeperChat, messages: BeeperMessage[], options: ConversationOptions = {}): PageContract {
  const units = messages.flatMap(message => splitLines(formatMessageText(message) || `[${message.type.toLowerCase()}]`, INNER_WIDTH, MAX_LINES)
    .map(content => ({ message, content })));
  const chronological: MessageUnit[][] = [];
  for (let index = 0; index < units.length; index += 2) chronological.push(units.slice(index, index + 2));
  const pages = chronological.reverse();
  const pageCountValue = Math.max(1, pages.length);
  const pageIndex = Math.max(0, Math.min(options.messagePage ?? 0, pageCountValue - 1));
  const visible = pages[pageIndex] ?? [];
  const directionCounts = { in: 0, out: 0 };
  const bubbles: TextContainerProperty[] = [];
  let y = 44;

  visible.forEach((unit, index) => {
    const direction = unit.message.isSender ? 'out' : 'in';
    directionCounts[direction] += 1;
    const suffix = directionCounts[direction] === 1 ? '' : `-${directionCounts[direction]}`;
    const measured = measureTextWrap(unit.content, INNER_WIDTH);
    const width = Math.max(96, Math.min(360, Math.ceil(Math.max(...measured.lineWidths, 0)) + 24));
    const height = Math.max(42, measured.lineCount * 27 + 14);
    bubbles.push(new TextContainerProperty({
      containerID: 10 + index, containerName: `bubble-${direction}${suffix}`,
      xPosition: unit.message.isSender ? 568 - width : 8, yPosition: y, width, height,
      borderWidth: 1, borderColor: unit.message.isSender ? 15 : 7, borderRadius: 6, paddingLength: 6,
      content: glassContent(unit.content), textColor: unit.message.isSender ? 4 : 2, zOrderIndex: 3 + index,
    }));
    y += height + 8;
  });
  if (!bubbles.length) {
    bubbles.push(new TextContainerProperty({
      containerID: 10, containerName: 'bubble-empty', xPosition: 8, yPosition: 52, width: 360, height: 48,
      borderWidth: 1, borderColor: 7, borderRadius: 6, paddingLength: 6,
      content: 'No messages on this page', textColor: 2, zOrderIndex: 3,
    }));
  }
  const pageLabel = ` · ${pageIndex + 1}/${pageCountValue}`;
  const page = {
    textObject: [
      new TextContainerProperty({
        containerID: 1, containerName: 'convo-head', xPosition: 8, yPosition: 4, width: 560, height: 36,
        content: glassContent(pxTruncate(`${chat.title}`, 540)), textColor: 4, zOrderIndex: 2,
      }),
      new TextContainerProperty({
        containerID: 2, containerName: 'event-layer', xPosition: 0, yPosition: 0, width: 576, height: 288,
        content: ' ', isEventCapture: 1, zOrderIndex: 1,
      }),
      ...bubbles,
      new TextContainerProperty({
        containerID: 3, containerName: 'composer', xPosition: 8, yPosition: 252, width: 560, height: 32,
        content: glassContent(`${options.composer || 'Tap to dictate'}${pageLabel}`), textColor: 3, zOrderIndex: 20,
      }),
    ],
    listObject: [],
    menuObject: menuFor({ name: 'conversation', accountID: chat.accountID, chatID: chat.id }, { archived: chat.isArchived }),
  };
  return { ...page, containerTotalNum: pageCount(page), pageCount: pageCountValue };
}

function splitLines(text: string, width: number, maxLines: number): string[] {
  if (measureTextWrap(text, width).lineCount <= maxLines) return [text];
  const chunks: string[] = [];
  let remaining = text;
  while (remaining) {
    let low = 1;
    let high = remaining.length;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (measureTextWrap(remaining.slice(0, mid), width).lineCount <= maxLines) low = mid;
      else high = mid - 1;
    }
    chunks.push(remaining.slice(0, low));
    remaining = remaining.slice(low);
  }
  return chunks;
}
