import { glassContent } from '../glassText';
import { ListContainerProperty, ListItemContainerProperty, MenuContainerProperty, MenuItemProperty, TextContainerProperty } from '@evenrealities/even_hub_sdk';
import { MENU_CANCEL } from '../menus';
import { pageCount, type PageContract } from '../pageContract';

export function buildVoiceDialogPage(notice = 'Choose what to do next'): PageContract {
  const page = {
    textObject: [new TextContainerProperty({
      containerID: 1, containerName: 'voice-title', xPosition: 80, yPosition: 28, width: 416, height: 72,
      borderWidth: 1, borderColor: 8, borderRadius: 8, paddingLength: 8,
      content: glassContent(`Voice note recorded\n${notice}`.slice(0, 160)), textColor: 4, zOrderIndex: 1,
    })],
    listObject: [new ListContainerProperty({
      containerID: 2, containerName: 'voice-actions', xPosition: 96, yPosition: 112, width: 384, height: 132,
      borderWidth: 1, borderColor: 8, borderRadius: 8, paddingLength: 4,
      isEventCapture: 1, zOrderIndex: 2,
      itemContainer: new ListItemContainerProperty({ itemCount: 3, itemWidth: 0, isItemSelectBorderEn: 1, itemName: ['Send audio', 'Transcribe', 'Cancel'] }),
    })],
    menuObject: new MenuContainerProperty({ menuItems: [new MenuItemProperty({ itemName: 'Cancel', itemID: MENU_CANCEL })] }),
  };
  return { ...page, containerTotalNum: pageCount(page) };
}
