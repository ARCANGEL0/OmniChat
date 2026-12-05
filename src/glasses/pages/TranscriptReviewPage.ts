import { glassContent } from '../glassText';
import { MenuContainerProperty, MenuItemProperty, TextContainerProperty } from '@evenrealities/even_hub_sdk';
import { pageCount, type PageContract } from '../pageContract';
import { MENU_CANCEL, MENU_RECORD_AGAIN, MENU_SEND_AUDIO, MENU_SEND_TEXT } from '../menus';

const PAGE_SIZE = 850;

export function buildTranscriptReviewPage(transcript: string, page = 0): PageContract {
  const pageCountValue = Math.max(1, Math.ceil(transcript.length / PAGE_SIZE));
  const pageIndex = Math.max(0, Math.min(page, pageCountValue - 1));
  const content = transcript.slice(pageIndex * PAGE_SIZE, (pageIndex + 1) * PAGE_SIZE);
  const pageContract = {
    textObject: [new TextContainerProperty({
      containerID: 1, containerName: 'transcript', xPosition: 12, yPosition: 12, width: 552, height: 264,
      borderWidth: 1, borderColor: 8, borderRadius: 6, paddingLength: 8,
      content: glassContent(`Review transcript ${pageIndex + 1}/${pageCountValue}\n\n${content}`), isEventCapture: 1, textColor: 3, zOrderIndex: 1,
    })],
    listObject: [],
    menuObject: new MenuContainerProperty({ menuItems: [
      new MenuItemProperty({ itemName: 'Send text', itemID: MENU_SEND_TEXT }),
      new MenuItemProperty({ itemName: 'Send audio', itemID: MENU_SEND_AUDIO }),
      new MenuItemProperty({ itemName: 'Record again', itemID: MENU_RECORD_AGAIN }),
      new MenuItemProperty({ itemName: 'Cancel', itemID: MENU_CANCEL }),
    ] }),
  };
  return { ...pageContract, containerTotalNum: pageCount(pageContract), pageCount: pageCountValue };
}
