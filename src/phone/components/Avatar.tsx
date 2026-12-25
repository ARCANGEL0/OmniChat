import type { BeeperChat } from '../../services/beeperClient';
import { avatarUrlForChat } from '../../glasses/messageMedia';
import { useObjectUrl, type BeeperConfig } from '../media';
import { Icon } from './Icon';

/** The chat's own picture when Beeper has one, otherwise initials or a group glyph. */
export function Avatar({ chat, config, small = false }: { chat: BeeperChat; config?: BeeperConfig; small?: boolean }) {
  const image = useObjectUrl(avatarUrlForChat(chat), config);
  const initial = [...(chat.title || '?').trim()][0]?.toUpperCase() || '?';
  return (
    <span className={`avatar${small ? ' small' : ''}`} aria-hidden="true">
      {image.status === 'ready' ? <img src={image.url} alt="" /> : chat.type === 'group' ? <Icon name="group" /> : initial}
    </span>
  );
}
