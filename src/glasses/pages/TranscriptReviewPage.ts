import { glassContent } from '../glassText';
import { MenuContainerProperty, MenuItemProperty, TextContainerProperty } from '@evenrealities/even_hub_sdk';
import { pageCount, type PageContract } from '../pageContract';
import { MENU_CANCEL, MENU_RECORD_AGAIN, MENU_REWRITE, MENU_SEND_AUDIO, MENU_SEND_TEXT } from '../menus';
import type { VoiceAction } from '../../services/audio/VoiceSessionController';

const PAGE_SIZE = 850;
interface ReviewAction {
  id: VoiceAction;
  label: string;
}

export function reviewActions(rewriteEnabled = false): ReviewAction[] {
  return [
    { id: 'sendText', label: 'Send as text' },
    { id: 'audio', label: 'Send as voice note' },
    ...(rewriteEnabled ? [{ id: 'rewrite' as const, label: 'Ask AI rewrite' }] : []),
    { id: 'recordAgain', label: 'Listen again' },
    { id: 'cancel', label: 'Cancel' },
  ];
}

export function reviewActionAt(index: number, rewriteEnabled = false): VoiceAction {
  const actions = reviewActions(rewriteEnabled);
  return actions[((index % actions.length) + actions.length) % actions.length].id;
}

export function buildTranscriptReviewPage(transcript: string, page = 0, actionIndex = 0, rewriteEnabled = false, notice = ''): PageContract {
  const pageCountValue = Math.max(1, Math.ceil(transcript.length / PAGE_SIZE));
  const pageIndex = Math.max(0, Math.min(page, pageCountValue - 1));
  const actions = reviewActions(rewriteEnabled);
  const selected = ((actionIndex % actions.length) + actions.length) % actions.length;
  const content = transcript.slice(pageIndex * PAGE_SIZE, (pageIndex + 1) * PAGE_SIZE);
  const actionText = actions.map((action, index) => `${index === selected ? '▶' : ' '} ${action.label}`).join('\n');
  const expanded = actions.length > 4;
  const pageContract = {
    textObject: [
      new TextContainerProperty({
        containerID: 1, containerName: 'transcript', xPosition: 12, yPosition: 12, width: 552, height: expanded ? 116 : 148,
        borderWidth: 1, borderColor: 8, borderRadius: 6, paddingLength: 6,
        content: glassContent(`Review transcript ${pageIndex + 1}/${pageCountValue}${notice ? `\n${notice}` : ''}\n${content}`), isEventCapture: 1, textColor: 3, zOrderIndex: 1,
      }),
      new TextContainerProperty({
        containerID: 2, containerName: 'review-actions', xPosition: 12, yPosition: expanded ? 136 : 168, width: 552, height: expanded ? 140 : 108,
        borderWidth: 1, borderColor: 8, borderRadius: 6, paddingLength: 4,
        content: glassContent(actionText), isEventCapture: 0, textColor: 4, zOrderIndex: 2,
      }),
    ],
    listObject: [],
    menuObject: new MenuContainerProperty({ menuItems: actions.map(action => new MenuItemProperty({
      itemName: action.label,
      itemID: action.id === 'sendText' ? MENU_SEND_TEXT : action.id === 'audio' ? MENU_SEND_AUDIO : action.id === 'rewrite' ? MENU_REWRITE : action.id === 'recordAgain' ? MENU_RECORD_AGAIN : MENU_CANCEL,
    })) }),
  };
  return { ...pageContract, containerTotalNum: pageCount(pageContract), pageCount: pageCountValue };
}
