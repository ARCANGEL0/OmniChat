import { glassContent } from '../glassText';
import { MenuContainerProperty, MenuItemProperty, TextContainerProperty } from '@evenrealities/even_hub_sdk';
import { pageCount, type PageContract } from '../pageContract';
import { MENU_CANCEL, MENU_RECORD_AGAIN, MENU_SEND_AUDIO, MENU_SEND_TEXT } from '../menus';
import type { VoiceAction } from '../../services/audio/VoiceSessionController';

const PAGE_SIZE = 850;
const LABELS = ['Send as text', 'Send as voice note', 'Listen again', 'Cancel'] as const;
const ACTIONS: VoiceAction[] = ['sendText', 'audio', 'recordAgain', 'cancel'];

export function reviewActionAt(index: number): VoiceAction {
  return ACTIONS[((index % ACTIONS.length) + ACTIONS.length) % ACTIONS.length];
}

export function buildTranscriptReviewPage(transcript: string, page = 0, actionIndex = 0): PageContract {
  const pageCountValue = Math.max(1, Math.ceil(transcript.length / PAGE_SIZE));
  const pageIndex = Math.max(0, Math.min(page, pageCountValue - 1));
  const selected = ((actionIndex % LABELS.length) + LABELS.length) % LABELS.length;
  const content = transcript.slice(pageIndex * PAGE_SIZE, (pageIndex + 1) * PAGE_SIZE);
  const actionText = LABELS.map((label, index) => `${index === selected ? '▶' : ' '} ${label}`).join('\n');
  const pageContract = {
    textObject: [
      new TextContainerProperty({
        containerID: 1, containerName: 'transcript', xPosition: 12, yPosition: 12, width: 552, height: 148,
        borderWidth: 1, borderColor: 8, borderRadius: 6, paddingLength: 6,
        content: glassContent(`Review transcript ${pageIndex + 1}/${pageCountValue}\n${content}`), isEventCapture: 0, textColor: 3, zOrderIndex: 1,
      }),
      new TextContainerProperty({
        containerID: 2, containerName: 'review-actions', xPosition: 12, yPosition: 168, width: 552, height: 108,
        borderWidth: 1, borderColor: 8, borderRadius: 6, paddingLength: 4,
        content: glassContent(actionText), isEventCapture: 1, textColor: 4, zOrderIndex: 2,
      }),
    ],
    listObject: [],
    menuObject: new MenuContainerProperty({ menuItems: [
      new MenuItemProperty({ itemName: 'Send as text', itemID: MENU_SEND_TEXT }),
      new MenuItemProperty({ itemName: 'Send as voice note', itemID: MENU_SEND_AUDIO }),
      new MenuItemProperty({ itemName: 'Listen again', itemID: MENU_RECORD_AGAIN }),
      new MenuItemProperty({ itemName: 'Cancel', itemID: MENU_CANCEL }),
    ] }),
  };
  return { ...pageContract, containerTotalNum: pageCount(pageContract), pageCount: pageCountValue };
}
