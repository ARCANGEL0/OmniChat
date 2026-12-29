// SVG network icons for the phone UI. The glasses have their own tiny bitmap icons.

import type { FC, ReactNode } from 'react';
import { BRAND_ICON_PATHS } from '../glasses/brandIcons';

export const PLATFORM_COLORS = {
  whatsapp: '#25D366', signal: '#3A76F0', telegram: '#0088CC', slack: '#4A154B',
  discord: '#5865F2', matrix: '#0DBD8B', imessage: '#5AC8FA', sms: '#8E8E93',
  email: '#EA4335', irc: '#CC9933', beeper: '#6366F1', other: '#6B7280',
};

export type PlatformName = keyof typeof PLATFORM_COLORS;

const PLATFORMS = Object.keys(PLATFORM_COLORS) as PlatformName[];

// Short names some accounts report instead of the network's full name.
const NICKNAMES = new Map<string, PlatformName>([
  ['wa', 'whatsapp'], ['whats', 'whatsapp'], ['tg', 'telegram'], ['sig', 'signal'],
  ['messenger', 'imessage'], ['dm', 'imessage'],
]);

export function normalizePlatform(raw: string): PlatformName {
  const id = raw.trim().toLowerCase();
  const nickname = NICKNAMES.get(id);
  if (nickname) return nickname;
  // Bridge types often wrap the name ("discordgo", "mautrix-telegram", "local-whatsapp").
  const contained = PLATFORMS.find(name => name !== 'other' && id.includes(name));
  return contained ?? 'other';
}

// Glyphs sit on a 24px grid and take the icon colour through currentColor.
const outline = { fill: 'none', stroke: 'currentColor', strokeWidth: 2 } as const;

const checkBadge = <path fillRule="evenodd" d="M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20zM5.6 12.9l1.8-1.8 2.6 2.6 6.6-6.6 1.8 1.8-8.4 8.4z" />;

// Slack's mark is one bar and one rounded tab, turned four times around the centre.
const slackArm = (
  <>
    <rect x="0" y="6.3" width="11.4" height="5" rx="2.5" />
    <path d="M8.9 5h2.5V2.5A2.5 2.5 0 1 0 8.9 5z" />
  </>
);
const slackMark = (
  <>
    {[0, 90, 180, 270].map(turn => <g key={turn} transform={`rotate(${turn} 12 12)`}>{slackArm}</g>)}
  </>
);

const GLYPHS: Record<PlatformName, ReactNode> = {
  whatsapp: <path d={BRAND_ICON_PATHS.WhatsApp} />,
  signal: checkBadge,
  telegram: <path d={BRAND_ICON_PATHS.Telegram} />,
  slack: slackMark,
  discord: <path d={BRAND_ICON_PATHS.Discord} />,
  matrix: <path {...outline} strokeWidth={3.5} d="M3 6l5 3 6-3 6 3v6l-6 3-6-3-5 3" />,
  imessage: <path d="M12 2a10 10 0 1 1-4.9 18.7L1.5 22l1.7-5.2A10 10 0 0 1 12 2z" />,
  sms: <path {...outline} d="M5 3h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2z" />,
  email: <path fillRule="evenodd" d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM4.5 7.5 12 12.2l7.5-4.7v2.4L12 14.6 4.5 9.9z" />,
  irc: <path {...outline} d="M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18zM3 12h18M12 3a4 9 0 0 1 0 18 4 9 0 0 1 0-18z" />,
  beeper: <path {...outline} d="M5 9.5 12 4.2l7 5.3V20H5zM12 13v7" />,
  other: checkBadge,
};

interface IconProps {
  size?: number;
  color?: string;
  className?: string;
}

function NetworkIcon({ platform, size = 24, color, className }: IconProps & { platform: PlatformName }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} color={color || PLATFORM_COLORS[platform]} fill="currentColor">
      {GLYPHS[platform]}
    </svg>
  );
}

const iconFor = (platform: PlatformName): FC<IconProps> => props => <NetworkIcon platform={platform} {...props} />;

export const PLATFORM_ICONS = Object.fromEntries(PLATFORMS.map(name => [name, iconFor(name)])) as Record<PlatformName, FC<IconProps>>;

export const {
  whatsapp: WhatsAppIcon, signal: SignalIcon, telegram: TelegramIcon, slack: SlackIcon,
  discord: DiscordIcon, matrix: MatrixIcon, imessage: iMessageIcon, sms: SMSIcon,
  email: EmailIcon, irc: IRCIcon, beeper: BeeperIcon, other: OtherIcon,
} = PLATFORM_ICONS;

export const PlatformIcon: FC<IconProps & { platformId: string }> = ({ platformId, ...icon }) => (
  <NetworkIcon platform={normalizePlatform(platformId)} {...icon} />
);

export default PlatformIcon;
