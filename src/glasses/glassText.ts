import { getAdvW } from '@evenrealities/pretext';
/** Firmware limit for a single list item label, in UTF-8 bytes. */
export const MAX_LIST_LABEL = 64;
/** Firmware limit for text content passed to create/rebuild, in UTF-8 bytes. */
export const MAX_TEXT_CONTENT = 1000;

const encoder = new TextEncoder();
export const utf8Length = (text: string): number => encoder.encode(text).length;

/** Latin-1 code points the G2 font does not include. */
const MISSING_LATIN1 = new Set([0xa8, 0xaf, 0xb4, 0xb5, 0xb8]);
const SAFE_G2_SYMBOLS = new Set([...'▶▷▲△▼▽◀◁│─━▁▂▃▄▅▆▇█●○■□★☆╭╮╯╰·'].map(char => char.codePointAt(0)));

/** Small-caps / IPA letters commonly used in decorative display names. */
const SMALL_CAPS: Record<string, string> = {
  ᴀ: 'A', ʙ: 'B', ᴄ: 'C', ᴅ: 'D', ᴇ: 'E', ꜰ: 'F', ғ: 'F', ɢ: 'G', ʜ: 'H', ɪ: 'I', ᴊ: 'J', ᴋ: 'K', ʟ: 'L',
  ᴍ: 'M', ɴ: 'N', ᴏ: 'O', ᴘ: 'P', ǫ: 'Q', ʀ: 'R', ꜱ: 'S', ᴛ: 'T', ᴜ: 'U', ᴠ: 'V', ᴡ: 'W', ʏ: 'Y', ᴢ: 'Z',
  '…': '...', '–': '-', '—': '-', '‘': "'", '’': "'", '“': '"', '”': '"', '•': '-',
};

/**
 * True when the firmware font has the glyph. pretext carries the font's
 * advance-width tables (Latin, Cyrillic/Greek, CJK, Hangul and a few emoji);
 * a zero width means the glasses would silently drop the character.
 */
export function nativeGlyph(code: number): boolean {
  if (SAFE_G2_SYMBOLS.has(code)) return true;
  if (code < 0x20 || code === 0x7f || MISSING_LATIN1.has(code)) return false;
  return getAdvW(code) > 0;
}

function supported(code: number, allowNewline: boolean): boolean {
  if (allowNewline && code === 0x0a) return true;
  return nativeGlyph(code);
}

/**
 * Map arbitrary text onto the G2 firmware glyph set.
 * Glyphs outside it are rejected or dropped by the glasses, and combining
 * marks inflate the byte length past firmware limits.
 */
export function toGlassGlyphs(text: string, allowNewline = false): string {
  let out = '';
  for (const char of (text ?? '').normalize('NFC')) {
    const mapped = SMALL_CAPS[char];
    if (mapped) { out += mapped; continue; }
    const code = char.codePointAt(0) ?? 0;
    if (supported(code, allowNewline)) { out += char; continue; }
    if (code < 0x20 || code === 0x7f) { out += ' '; continue; }
    // Try the compatibility decomposition (e.g. "ŝ" -> "s", "ﬁ" -> "fi"), keeping only supported base glyphs.
    for (const part of char.normalize('NFKD')) {
      const partCode = part.codePointAt(0) ?? 0;
      if (supported(partCode, false)) out += part;
    }
  }
  return out;
}

function clampBytes(text: string, maxBytes: number): string {
  if (utf8Length(text) <= maxBytes) return text;
  const chars = [...text];
  while (chars.length && utf8Length(`${chars.join('')}...`) > maxBytes) chars.pop();
  return `${chars.join('').trimEnd()}...`;
}

/** Make arbitrary user text safe for a single G2 list item. */
export function glassLabel(text: string | undefined, fallback = 'Untitled', maxBytes = MAX_LIST_LABEL): string {
  const clean = toGlassGlyphs(text ?? '').replace(/\s+/g, ' ').trim();
  return clampBytes(clean || fallback, maxBytes);
}

/** Make arbitrary user text safe for a G2 text container. */
export function glassContent(text: string): string {
  const clean = toGlassGlyphs(text, true).replace(/\t/g, ' ');
  return clampBytes(clean.trim() ? clean : ' ', MAX_TEXT_CONTENT);
}
