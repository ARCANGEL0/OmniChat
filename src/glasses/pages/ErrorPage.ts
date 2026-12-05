import { TextContainerProperty } from '@evenrealities/even_hub_sdk';
import { glassContent } from '../glassText';
import { menuFor } from '../menus';
import { pageCount, type PageContract } from '../pageContract';

/** Minimal, always-valid page shown when a richer page fails to render. */
export function buildErrorPage(reason: string): PageContract {
  const page = {
    textObject: [new TextContainerProperty({
      containerID: 1, containerName: 'render-error', xPosition: 24, yPosition: 60, width: 528, height: 168,
      borderWidth: 1, borderColor: 8, borderRadius: 8, paddingLength: 12,
      content: glassContent(`Could not show this page\n${reason.slice(0, 120)}\n\nDouble-tap to go back`),
      isEventCapture: 1, textColor: 4, zOrderIndex: 1,
    })],
    listObject: [],
    menuObject: menuFor({ name: 'chats', accountID: '', archived: false }),
  };
  return { ...page, containerTotalNum: pageCount(page) };
}
