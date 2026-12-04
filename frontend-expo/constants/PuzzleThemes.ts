import { definitionForThemeKey } from './Definitions';

export const RATED_BOARD_COLOR = '#4C6EF5';

// Keys match the existing Lichess tags and Ratings columns.
// Descriptions come from THEME_DEFINITIONS (kid-friendly blurbs).
export const PUZZLE_THEMES = [
  { title: 'Fork', key: 'fork', color: '#FF6B4A', description: definitionForThemeKey('fork')! },
  { title: 'Pin', key: 'pin', color: '#14B89A', description: definitionForThemeKey('pin')! },
  { title: 'Promotion', key: 'promotion', color: '#FFB020', description: definitionForThemeKey('promotion')! },
  { title: 'Skewer', key: 'skewer', color: '#FF8A1F', description: definitionForThemeKey('skewer')! },
  { title: 'Back Rank', key: 'backRankMate', color: '#4C6EF5', description: definitionForThemeKey('backRankMate')! },
  {
    title: 'Discovered Attack',
    key: 'discoveredAttack',
    color: '#2D9CFF',
    description: definitionForThemeKey('discoveredAttack')!,
  },
  { title: 'Trapped Piece', key: 'trappedPiece', color: '#9B5DE5', description: definitionForThemeKey('trappedPiece')! },
  {
    title: 'Removing Defender',
    key: 'capturingDefender',
    color: '#FF4D8D',
    description: definitionForThemeKey('capturingDefender')!,
  },
  { title: 'Smothered Mate', key: 'smotheredMate', color: '#00B377', description: definitionForThemeKey('smotheredMate')! },
  { title: 'Zugzwang', key: 'zugzwang', color: '#00A3E0', description: definitionForThemeKey('zugzwang')! },
] as const;

export type PuzzleTheme = (typeof PUZZLE_THEMES)[number];

export function firstUnlockedTheme(tags: unknown, unlocked: readonly string[]): string | undefined {
  return typeof tags === 'string' ? tags.split(/\s+/).find(tag => unlocked.includes(tag)) : undefined;
}

export const PUZZLE_THEME_TEXT_COLOR = '#FFFFFF';
/** The locked "Coming Soon" row under the theme ratings. */
export const COMING_SOON_COLOR = '#B8B8C8';
/** The jigsaw board a set of nine puzzles is drawn on. It is the same in every app theme. */
/** The Rated Puzzles board. `well` is the recess a solved piece leaves behind. */
export const PUZZLE_BOARD = { frame: '#DDDDDD', well: '#BFBFC6', piece: '#FFFFFF' } as const;

/** The ten tactics available for mixed boards and Theme Focus. */
export const DEFAULT_UNLOCKED_THEMES: readonly string[] = PUZZLE_THEMES.map(theme => theme.key);

/** #RGB, #RRGGBB and #RRGGBBAA all read as their red, green and blue channels (alpha is dropped). */
const channels = (hex: string) => {
  const digits = hex.replace('#', '');
  const full = digits.length < 6 ? [...digits.slice(0, 3)].map(digit => digit + digit).join('') : digits;
  return [0, 2, 4].map(offset => parseInt(full.slice(offset, offset + 2), 16));
};
const toHex = (values: number[]) =>
  `#${values.map(value => Math.round(Math.min(255, Math.max(0, value))).toString(16).padStart(2, '0')).join('')}`.toUpperCase();

/** Moves a color toward its own gray by `amount` (0 = unchanged, 1 = fully gray). */
export function desaturate(hex: string, amount: number): string {
  const [r, g, b] = channels(hex);
  const gray = 0.299 * r + 0.587 * g + 0.114 * b;
  return toHex([r, g, b].map(value => value + (gray - value) * amount));
}

/** How much darker the chunky bottom edge is than its face (rating rows and `ChunkyButton`). */
export const EDGE_DARKEN = 0.22;

/** A darker shade of the same color, for the chunky bottom edge on rating rows and buttons. */
export function darken(hex: string, amount: number): string {
  return toHex(channels(hex).map(value => value * (1 - amount)));
}
