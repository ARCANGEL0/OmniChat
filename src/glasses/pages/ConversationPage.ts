import { TextContainerProperty } from '@evenrealities/even_hub_sdk';
import { measureTextWrap, pxTruncate } from '@evenrealities/pretext';
import { formatMessageText, type BeeperChat, type BeeperMessage } from '../../services/beeperClient';
import { menuFor } from '../menus';
import { pageCount, type PageContract } from '../pageContract';

interface ConversationOptions {
  composer?: string;
  messagePage?: number;
}

export function buildConversationPage(chat: BeeperChat, messages: BeeperMessage[], options: ConversationOptions = {}): PageContract {
  const bubbles: TextContainerProperty[] = [];
  const directionCounts = { in: 0, out: 0 };
  let y = 44;
  const recent = messages.slice(-2);
  recent.forEach((message, index) => {
    const direction = message.isSender ? 'out' : 'in';
    directionCounts[direction] += 1;
    const suffix = directionCounts[direction] === 1 ? '' : `-${directionCounts[direction]}`;
    const raw = formatMessageText(message) || `[${message.type.toLowerCase()}]`;
    const innerWidth = 336;
    const content = truncateLines(raw, innerWidth, 4);
    const measured = measureTextWrap(content, innerWidth);
    const width = Math.max(96, Math.min(360, Math.ceil(Math.max(...measured.lineWidths, 0)) + 24));
    const height = Math.max(42, measured.lineCount * 27 + 14);
    if (y + height > 246) return;
    bubbles.push(new TextContainerProperty({
      containerID: 10 + index, containerName: `bubble-${direction}${suffix}`,
      xPosition: message.isSender ? 568 - width : 8, yPosition: y, width, height,
      borderWidth: 1, borderColor: message.isSender ? 15 : 7, borderRadius: 6, paddingLength: 6,
      content, textColor: message.isSender ? 4 : 2, zOrderIndex: 3 + index,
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
  const page = {
    textObject: [
      new TextContainerProperty({
        containerID: 1, containerName: 'convo-head', xPosition: 8, yPosition: 4, width: 560, height: 36,
        content: pxTruncate(`${chat.title} · ${chat.accountID}`, 540), textColor: 4, zOrderIndex: 1,
      }),
      new TextContainerProperty({
        containerID: 2, containerName: 'event-layer', xPosition: 0, yPosition: 0, width: 576, height: 288,
        content: ' ', isEventCapture: 1, zOrderIndex: 0,
      }),
      ...bubbles,
      new TextContainerProperty({
        containerID: 3, containerName: 'composer', xPosition: 8, yPosition: 252, width: 560, height: 32,
        content: options.composer || 'Tap to dictate', textColor: 3, zOrderIndex: 20,
      }),
    ],
    listObject: [],
    menuObject: menuFor({ name: 'conversation', accountID: chat.accountID, chatID: chat.id }, { archived: chat.isArchived }),
  };
  return { ...page, containerTotalNum: pageCount(page) };
}

function truncateLines(text: string, width: number, maxLines: number): string {
  if (measureTextWrap(text, width).lineCount <= maxLines) return text;
  let low = 0;
  let high = text.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (measureTextWrap(`${text.slice(0, mid)}…`, width).lineCount <= maxLines) low = mid;
    else high = mid - 1;
  }
  return `${text.slice(0, low)}…`;
}
