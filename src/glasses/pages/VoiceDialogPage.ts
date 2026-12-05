import { MenuContainerProperty, MenuItemProperty } from '@evenrealities/even_hub_sdk';
import { MENU_CANCEL } from '../menus';
import type { PageContract } from '../pageContract';
import { buildTextListPage } from '../textList';

export const VOICE_CHOICES = ['Send audio', 'Transcribe', 'Cancel'] as const;

export function buildVoiceDialogPage(notice = 'Choose what to do next', cursor = 0): PageContract {
  return buildTextListPage({
    name: 'voice', title: 'Voice note recorded', subtitle: notice.slice(0, 120),
    labels: [...VOICE_CHOICES], cursor, emptyLabel: 'Cancel', dialog: true,
    menu: new MenuContainerProperty({ menuItems: [new MenuItemProperty({ itemName: 'Cancel', itemID: MENU_CANCEL })] }),
  });
}
