import { glassContent } from '../glassText';
import { MenuContainerProperty, MenuItemProperty, TextContainerProperty } from '@evenrealities/even_hub_sdk';
import { pageCount, type PageContract } from '../pageContract';
import { MENU_CANCEL } from '../menus';

export function buildVoiceStatusPage(message: string): PageContract {
  const page = {
    textObject: [new TextContainerProperty({
      containerID: 1, containerName: 'voice-status', xPosition: 36, yPosition: 72, width: 504, height: 144,
      borderWidth: 1, borderColor: 8, borderRadius: 8, paddingLength: 12,
      content: glassContent(message.slice(0, 240)), isEventCapture: 1, textColor: 4, zOrderIndex: 1,
    })],
    listObject: [],
    menuObject: new MenuContainerProperty({ menuItems: [new MenuItemProperty({ itemName: 'Cancel', itemID: MENU_CANCEL })] }),
  };
  return { ...page, containerTotalNum: pageCount(page) };
}
