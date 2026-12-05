/** Firmware limit for a single list item label. */
export const MAX_LIST_LABEL = 64;
/** Firmware limit for text content passed to create/rebuild. */
export const MAX_TEXT_CONTENT = 1000;

/**
 * Make arbitrary user text safe for a G2 list item: single line, no control
 * characters, no glyphs outside the Basic Multilingual Plane (emoji are not in
 * the firmware font), and within the 64-character firmware cap.
 */
export function glassLabel(text: string | undefined, fallback = 'Untitled'): string {
  const clean = Array.from(text ?? '')
    .map(char => {
      const code = char.codePointAt(0) ?? 0;
      if (code > 0xffff) return '';
      if (code < 0x20 || code === 0x7f || code === 0xfe0f || code === 0x200d) return ' ';
      return char;
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
  const value = clean || fallback;
  return value.length <= MAX_LIST_LABEL ? value : `${value.slice(0, MAX_LIST_LABEL - 1).trimEnd()}…`;
}

/** Clamp text container content to the firmware create/rebuild limit. */
export function glassContent(text: string): string {
  const value = text.replace(/[\u{10000}-\u{10FFFF}]/gu, '');
  return value.length <= MAX_TEXT_CONTENT ? value || ' ' : `${value.slice(0, MAX_TEXT_CONTENT - 1)}…`;
}
