import { describe, expect, it } from 'vitest';
import { AppStore } from '../src/state/appStore';
import type { BeeperAccount, BeeperChat } from '../src/services/beeperClient';
import { buildChatListRenderPlan } from '../src/glasses/pages/ChatListPage';
import { imageJobSignature } from '../src/glasses/imageJobs';
import { assertPageContract } from '../src/glasses/layout';

const chat = (id: string, lastActivity?: string): BeeperChat => ({
  id, accountID: 'discord', title: id, type: 'group', participants: { items: [], hasMore: false, total: 0 },
  lastActivity, unreadCount: 0, isArchived: false, isMuted: false, isPinned: false,
} as BeeperChat);

describe('Discord chats with missing activity', () => {
  it('sorts valid activity first without reading undefined localeCompare', () => {
    const store = new AppStore();
    expect(() => store.setChats('discord', false, [chat('missing'), chat('active', '2026-01-01T00:00:00Z')])).not.toThrow();
    expect(store.chatsFor('discord', false).map(item => item.id)).toEqual(['active', 'missing']);
  });

  it('renders profile photos and titles in two cached visual panels', () => {
    const account: BeeperAccount = { accountID: 'discord', network: 'Discord', status: 'connected', user: { id: 'self', fullName: 'Personal' } };
    const chats = Array.from({ length: 5 }, (_, index) => ({ ...chat(`chat-${index}`, '2026-01-01T00:00:00Z'), title: `Person ${index}`, imgURL: index === 0 ? 'mxc://avatar' : undefined }));
    const config = { baseUrl: 'http://beeper.test', token: 'secret' };
    const first = buildChatListRenderPlan(account, chats, false, 0, config, '12:34');
    const second = buildChatListRenderPlan(account, chats, false, 4, config, '12:34');
    assertPageContract(first.page);
    const visualJobs = first.imageJobs.filter(job => job.containerName.startsWith('chat-vis'));
    expect(visualJobs).toHaveLength(2);
    expect(first.page.textObject.find(item => item.containerName === 'chat-list')?.content).not.toContain('Person 0');
    expect(imageJobSignature(visualJobs)).toBe(imageJobSignature(second.imageJobs.filter(job => job.containerName.startsWith('chat-vis'))));
    expect(first.page.textObject.some(item => item.containerName === 'chat-cursor' && item.content?.includes('▶'))).toBe(true);
    expect(first.page.textObject[0].content).toContain('Discord');
    expect(first.page.textObject.some(item => item.content === '12:34')).toBe(true);
    expect((first.page.imageObject ?? []).length).toBeLessThanOrEqual(4);
  });
});
