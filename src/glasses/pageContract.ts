import type { ImageContainerProperty, ListContainerProperty, MenuContainerProperty, TextContainerProperty } from '@evenrealities/even_hub_sdk';

export interface PageContract {
  containerTotalNum: number;
  pageCount?: number;
  textObject: TextContainerProperty[];
  listObject: ListContainerProperty[];
  imageObject?: ImageContainerProperty[];
  menuObject?: MenuContainerProperty;
}

export function pageCount(page: Omit<PageContract, 'containerTotalNum'>): number {
  return page.textObject.length + page.listObject.length + (page.imageObject?.length ?? 0);
}
