import { glassContent } from '../glassText';
import { MenuContainerProperty, MenuItemProperty, TextContainerProperty } from '@evenrealities/even_hub_sdk';
import { pageCount, type PageContract } from '../pageContract';
import { MENU_CANCEL } from '../menus';

export function buildRewritingPage(frame = 0): PageContract {
  const position = frame % 12;
  const bar = Array.from({ length: 12 }, (_, index) => index === position ? '█' : '─').join('');
  const page = {
    textObject: [new TextContainerProperty({
      containerID: 1, containerName: 'voice-status', xPosition: 36, yPosition: 72, width: 504, height: 144,
      borderWidth: 1, borderColor: 8, borderRadius: 8, paddingLength: 12,
      content: glassContent(`AI rewriting...\n${bar}\n\nFixing only transcription errors`), isEventCapture: 1, textColor: 4, zOrderIndex: 1,
    })],
    listObject: [],
    menuObject: new MenuContainerProperty({ menuItems: [new MenuItemProperty({ itemName: 'Cancel', itemID: MENU_CANCEL })] }),
  };
  return { ...page, containerTotalNum: pageCount(page) };
}
