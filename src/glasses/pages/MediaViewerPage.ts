import { TextContainerProperty } from '@evenrealities/even_hub_sdk';
import { getTextWidth, pxTruncate } from '@evenrealities/pretext';
import type { BeeperChat, BeeperMessage } from '../../services/beeperClient';
import { formatDuration, type MediaInfo } from '../../domain/media';
import { glassContent, toGlassGlyphs } from '../glassText';
import { menuForFocusedMessage } from '../menus';
import { pageCount, type GlassesRenderPlan } from '../pageContract';
import { composerParts, unicodeImagePart, type ImagePart } from '../chrome';
import { iconFor, iconPart, thumbPart, type BeeperConfig } from '../mediaParts';

/*
 * "View message" pages for media the glasses cannot show in place: an audio
 * player (sound comes from the phone or earbuds) and an info card for files,
 * videos and view-once media. Both keep the conversation's topbar and typebox.
 */
const SPACE_W = getTextWidth(' ') || 5;
const ICON_INDENT = ' '.repeat(Math.ceil(30 / SPACE_W));
const FRAME = { x: 40, y: 50, width: 496, height: 192 };
const BAR_CELLS = 12;

export interface AudioState {
  position: number;
  duration?: number;
  playing: boolean;
  loading: boolean;
  blocked: boolean;
  failed: boolean;
}

interface ViewerOptions {
  now?: string;
  composer?: string;
  network?: string;
  beeperConfig?: BeeperConfig;
}

function timeOf(message: BeeperMessage): string {
  const date = new Date(message.timestamp);
  return Number.isNaN(date.getTime()) ? '' : `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

const fromLine = (message: BeeperMessage): string =>
  `${message.isSender ? 'You' : toGlassGlyphs(message.senderName || 'Unknown')} · ${timeOf(message)}`;

/** Text frame, title bar and typebox shared by both viewers. */
function viewerPage(chat: BeeperChat, body: string, images: ImagePart[], options: ViewerOptions): GlassesRenderPlan {
  const title = chat.title || 'Conversation';
  const headerPart = unicodeImagePart({ id: 20, name: 'view-title', text: title, x: 8, y: 4, width: 288, height: 34, fontSize: 20, lineHeight: 26 });
  const composer = composerParts(false);
  const clock = options.now ?? '';
  const titleText = headerPart ? ' '.repeat(Math.ceil(300 / SPACE_W)) : pxTruncate(toGlassGlyphs(title), 420);
  const parts = [...(headerPart ? [headerPart] : []), ...images, composer.mic];
  const page = {
    textObject: [
      new TextContainerProperty({
        containerID: 1, containerName: 'topbar', xPosition: 4, yPosition: 2, width: 568, height: 36, paddingLength: 2,
        borderWidth: 0, borderColor: 0, borderRadius: 0, isEventCapture: 0, zOrderIndex: 1,
        content: glassContent(`${titleText}${' '.repeat(Math.max(1, Math.floor((560 - getTextWidth(titleText) - getTextWidth(clock)) / SPACE_W)))}${clock}`),
      }),
      new TextContainerProperty({
        containerID: 2, containerName: 'view-body', xPosition: FRAME.x, yPosition: FRAME.y, width: FRAME.width, height: FRAME.height,
        paddingLength: 8, borderWidth: 1, borderColor: 6, borderRadius: 8, isEventCapture: 0, zOrderIndex: 2,
        content: glassContent(body),
      }),
      composer.input(options.composer || 'Double tap to go back'),
    ],
    listObject: [],
    imageObject: parts.map(part => part.container),
    menuObject: menuForFocusedMessage(),
  };
  return { page: { ...page, containerTotalNum: pageCount(page) }, imageJobs: parts.map(part => part.job) };
}

/** `▶ 00:12   ━━━━━━──────   01:23`; the bar fills as the note plays. */
export function transportLine(state: AudioState, fallbackDuration?: string): string {
  const total = state.duration && Number.isFinite(state.duration) ? state.duration : undefined;
  const filled = total ? Math.max(0, Math.min(BAR_CELLS, Math.round((state.position / total) * BAR_CELLS))) : 0;
  const end = formatDuration(total) ?? fallbackDuration ?? '--:--';
  return `${state.playing ? '▶' : '▷'}  ${formatDuration(Math.floor(state.position)) ?? '00:00'}   ${'━'.repeat(filled)}${'─'.repeat(BAR_CELLS - filled)}   ${end}`;
}

export function buildAudioPlayerPage(chat: BeeperChat, message: BeeperMessage, media: MediaInfo, state: AudioState, options: ViewerOptions = {}): GlassesRenderPlan {
  const name = media.kind === 'voice' ? 'Voice message' : toGlassGlyphs(media.attachment?.fileName || 'Audio');
  const hint = state.failed ? "Couldn't load audio"
    : state.blocked ? 'Play it on your phone'
      : state.loading ? 'Loading...'
        : 'Tap play/pause · Swipe to skip 10 s';
  const body = [
    `${ICON_INDENT}${pxTruncate(name, 420)}`,
    `${ICON_INDENT}${fromLine(message)}`,
    '',
    transportLine(state, media.durationLabel),
    '',
    hint,
  ].join('\n');
  const icon = iconPart(iconFor(media) ?? 'speaker', 21, 'view-icon', FRAME.x + 10, FRAME.y + 10);
  return viewerPage(chat, body, [icon], options);
}

export function buildMediaInfoPage(chat: BeeperChat, message: BeeperMessage, media: MediaInfo, options: ViewerOptions = {}): GlassesRenderPlan {
  if (media.kind === 'video') {
    const width = 192;
    const thumb = thumbPart(media, 21, 'view-thumb', FRAME.x + Math.round((FRAME.width - width) / 2), FRAME.y + 10, width, 108, options.beeperConfig);
    const caption = media.caption ? pxTruncate(toGlassGlyphs(media.caption), 460) : 'Video';
    const body = `\n\n\n\n${caption}${media.durationLabel ? ` · ${media.durationLabel}` : ''}\nPlay it on your phone`;
    return viewerPage(chat, body, [thumb], options);
  }
  const network = options.network || 'the network';
  const lines = media.kind === 'viewOnce'
    ? [`${ICON_INDENT}View once message`, `${ICON_INDENT}${fromLine(message)}`, '', 'View once media opens only in', `${network} on your phone.`]
    : [
      `${ICON_INDENT}${pxTruncate(toGlassGlyphs(media.name), 420)}`,
      `${ICON_INDENT}${media.typeLabel}${media.sizeLabel ? ` · ${media.sizeLabel}` : ''}`,
      '',
      `${fromLine(message)}`,
      'Open it on your phone.',
    ];
  const icon = iconPart(iconFor(media) ?? 'file', 21, 'view-icon', FRAME.x + 10, FRAME.y + 10);
  return viewerPage(chat, lines.join('\n'), [icon], options);
}
