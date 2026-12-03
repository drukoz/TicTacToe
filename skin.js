/**
 * Snake skin rules — pure, DOM-free ES module.
 *
 * A skin is a player's { name, color } for their snake. Every exported function
 * is pure: the value passed in is never mutated, and no function reads from or
 * writes to storage. The page owns all I/O (reading and writing the stored
 * string); this module only validates, normalises and derives values.
 *
 * None of these functions throw on bad input: unexpected types, malformed
 * strings and unparseable JSON all fall back to sensible defaults.
 */

/** Storage key the page uses to persist the skin. */
export const SKIN_KEY = 'snake.skin';

/** Maximum name length in characters (code points, so an emoji counts once). */
export const NAME_MAX = 16;

/** The skin used whenever nothing valid is supplied. */
export const DEFAULT_SKIN = Object.freeze({ name: 'Snake', color: '#4ade80' });

/** A 3- or 6-digit hex colour, any case; the caller trims surrounding space. */
const HEX_COLOR = /^#([\da-f]{3}|[\da-f]{6})$/i;

/** Control characters (C0 block and DEL) are stripped from names. */
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/g;

/** A run of whitespace (any kind) collapses to a single space. */
const WHITESPACE_RUN = /\s+/g;

/**
 * Lowercase a 0..255 channel to a two-digit hex pair, clamped into range.
 *
 * @param {number} value channel value
 * @returns {string} two hex digits
 */
function channelHex(value) {
  const clamped = Math.max(0, Math.min(255, Math.round(value)));
  return clamped.toString(16).padStart(2, '0');
}

/**
 * Normalise a colour to a canonical lowercase `#rrggbb`.
 *
 * Accepts `#rgb` (expanded: `#abc` -> `#aabbcc`) or `#rrggbb`, in any case and
 * with surrounding whitespace. Everything else — other strings, named colours,
 * `rgb(...)`, non-strings — yields null.
 *
 * @param {unknown} value candidate colour
 * @returns {string|null} lowercase `#rrggbb`, or null when not a valid hex colour
 */
export function normalizeColor(value) {
  if (typeof value !== 'string') return null;
  const match = HEX_COLOR.exec(value.trim());
  if (match === null) return null;
  const digits = match[1];
  const hex =
    digits.length === 3
      ? digits[0] + digits[0] + digits[1] + digits[1] + digits[2] + digits[2]
      : digits;
  return `#${hex.toLowerCase()}`;
}

/**
 * Normalise a display name.
 *
 * Non-strings become the default name. Otherwise: control characters are
 * removed, the text is trimmed and every whitespace run is collapsed to one
 * space, the result is cut to NAME_MAX code points (an emoji is one code point
 * and is never split), then trimmed again. An empty result becomes the default.
 *
 * @param {unknown} value candidate name
 * @returns {string} a trimmed, single-spaced, length-bounded name
 */
export function normalizeName(value) {
  if (typeof value !== 'string') return DEFAULT_SKIN.name;
  const collapsed = value
    .replace(CONTROL_CHARS, '')
    .trim()
    .replace(WHITESPACE_RUN, ' ');
  const cut = Array.from(collapsed).slice(0, NAME_MAX).join('').trim();
  return cut.length === 0 ? DEFAULT_SKIN.name : cut;
}

/**
 * Mix a colour toward white (positive amount) or black (negative amount).
 *
 * The amount is clamped to [-1, 1]; 0 leaves the colour unchanged, -1 is black
 * and 1 is white. An invalid `hex` shades the default colour instead. The math
 * per channel is `round(c + (target - c) * |amount|)` with target 255 (white) or
 * 0 (black).
 *
 * @param {unknown} hex base colour (`#rgb` / `#rrggbb`)
 * @param {number} amount shade strength, -1..1
 * @returns {string} lowercase `#rrggbb`
 */
export function shadeColor(hex, amount) {
  const base = normalizeColor(hex) ?? DEFAULT_SKIN.color;
  const clamped = Number.isFinite(amount) ? Math.max(-1, Math.min(1, amount)) : 0;
  const target = clamped < 0 ? 0 : 255;
  const factor = Math.abs(clamped);
  const r = parseInt(base.slice(1, 3), 16);
  const g = parseInt(base.slice(3, 5), 16);
  const b = parseInt(base.slice(5, 7), 16);
  const mix = (channel) => channel + (target - channel) * factor;
  return `#${channelHex(mix(r))}${channelHex(mix(g))}${channelHex(mix(b))}`;
}

/**
 * The head colour for a given body colour (a fixed darker shade).
 *
 * @param {unknown} color body colour
 * @returns {string} lowercase `#rrggbb`
 */
export function headColor(color) {
  return shadeColor(color, -0.45);
}

/**
 * Build a frozen skin from any input.
 *
 * The name runs through normalizeName; the colour through normalizeColor,
 * falling back to the default colour. No-argument and null calls give exactly
 * the default skin.
 *
 * @param {unknown} input object with optional `name` and `color`
 * @returns {Readonly<{name: string, color: string}>} frozen { name, color }
 */
export function makeSkin(input) {
  const source = input !== null && typeof input === 'object' ? input : {};
  const name = normalizeName(source.name);
  const color = normalizeColor(source.color) ?? DEFAULT_SKIN.color;
  return Object.freeze({ name, color });
}

/**
 * Parse a stored skin string (JSON of `{ name, color }`).
 *
 * Never throws: null, a non-string, invalid JSON or a non-object all yield the
 * default skin; anything else is handed to makeSkin.
 *
 * @param {unknown} raw stored string
 * @returns {Readonly<{name: string, color: string}>} frozen { name, color }
 */
export function parseSkin(raw) {
  if (typeof raw !== 'string') return makeSkin();
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return makeSkin();
  }
  if (parsed === null || typeof parsed !== 'object') return makeSkin();
  return makeSkin(parsed);
}

/**
 * Serialise a skin to the string the page stores.
 *
 * @param {unknown} skin candidate skin
 * @returns {string} JSON of the normalised `{ name, color }`
 */
export function serializeSkin(skin) {
  const { name, color } = makeSkin(skin);
  return JSON.stringify({ name, color });
}
