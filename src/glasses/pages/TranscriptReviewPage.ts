import { MenuContainerProperty, MenuItemProperty, TextContainerProperty } from '@evenrealities/even_hub_sdk';
import { pageCount, type PageContract } from '../pageContract';
import { MENU_CANCEL, MENU_RECORD_AGAIN, MENU_SEND_AUDIO, MENU_SEND_TEXT } from '../menus';

export function buildTranscriptReviewPage(transcript: string): PageContract {
  const page = {
    textObject: [new TextContainerProperty({
      containerID: 1, containerName: 'transcript', xPosition: 12, yPosition: 12, width: 552, height: 264,
      borderWidth: 1, borderColor: 8, borderRadius: 6, paddingLength: 8,
      content: `Review transcript\n\n${transcript.slice(0, 850)}`, isEventCapture: 1, textColor: 3, zOrderIndex: 1,
    })],
    listObject: [],
    menuObject: new MenuContainerProperty({ menuItems: [
      new MenuItemProperty({ itemName: 'Send text', itemID: MENU_SEND_TEXT }),
      new MenuItemProperty({ itemName: 'Send audio', itemID: MENU_SEND_AUDIO }),
      new MenuItemProperty({ itemName: 'Record again', itemID: MENU_RECORD_AGAIN }),
      new MenuItemProperty({ itemName: 'Cancel', itemID: MENU_CANCEL }),
    ] }),
  };
  return { ...page, containerTotalNum: pageCount(page) };
}
