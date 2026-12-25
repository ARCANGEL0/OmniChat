import { TextContainerProperty } from '@evenrealities/even_hub_sdk';
import { getTextWidth } from '@evenrealities/pretext';
import { glassContent } from '../glassText';
import { menuFor } from '../menus';
import { pageCount, type GlassesRenderPlan } from '../pageContract';
import { appLogoPart } from '../networkVisuals';

const SPACE_W = getTextWidth(' ') || 5;
const WAVE = '▁▂▃▄▅▆▇█▇▆▅▄▃▂';
const BARS = 10;

/** One frame of the rolling level-bar spinner. */
export function spinnerFrame(frame: number): string {
  return Array.from({ length: BARS }, (_, index) => WAVE[(index + frame) % WAVE.length]).join('');
}

const centre = (text: string): string => `${' '.repeat(Math.max(0, Math.floor((572 - getTextWidth(text)) / 2 / SPACE_W)))}${text}`;

/**
 * Centred logo, name, status line and an animated bar spinner. Only the
 * text changes between frames, so the animation is an in-place update.
 * `frame` is omitted for static states (setup needed, connection failed).
 */
export function buildLoadingPage(label: string, frame?: number, detail = ''): GlassesRenderPlan {
  const logo = appLogoPart(23, 'omni-logo', 264, 56, 48);
  const lines = ['OmniChat', label, frame === undefined ? detail : spinnerFrame(frame)].filter(Boolean);
  const page = {
    textObject: [
      new TextContainerProperty({
        containerID: 1, containerName: 'loading', xPosition: 0, yPosition: 116, width: 576, height: 140,
        paddingLength: 2, borderWidth: 0, borderColor: 0, borderRadius: 0,
        content: glassContent(lines.map(centre).join('\n')), isEventCapture: 1, zOrderIndex: 1,
      }),
    ],
    listObject: [],
    imageObject: [logo.container],
    menuObject: menuFor({ name: 'networks' }),
  };
  return { page: { ...page, containerTotalNum: pageCount(page) }, imageJobs: [logo.job] };
}
