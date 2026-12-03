/** Kid-friendly theme blurbs used by puzzles and lessons. */
export type ThemeDefinition = {
  themeKey: string;
  title: string;
  definition: string;
};

/** Kid-friendly glossary entries for common chess words. */
export type KeyTermDefinition = {
  term: string;
  definition: string;
};

export const THEME_DEFINITIONS = [
  {
    themeKey: 'fork',
    title: 'Fork',
    definition: 'When one move hits two pieces at once',
  },
  {
    themeKey: 'pin',
    title: 'Pin',
    definition: 'When a piece cannot move without losing more',
  },
  {
    themeKey: 'promotion',
    title: 'Promotion',
    definition: 'When a pawn reaches the end and becomes powerful',
  },
  {
    themeKey: 'skewer',
    title: 'Skewer',
    definition: 'When you are stuck defending another piece',
  },
  {
    themeKey: 'backRankMate',
    title: 'Back Rank',
    definition: 'When the king is trapped behind a wall',
  },
  {
    themeKey: 'discoveredAttack',
    title: 'Discovered Attack',
    definition: 'When stepping aside reveals a hidden attack',
  },
  {
    themeKey: 'trappedPiece',
    title: 'Trapped Piece',
    definition: 'When a piece has nowhere safe to run',
  },
  {
    themeKey: 'capturingDefender',
    title: 'Defender',
    definition: 'When you take away the piece keeping another safe',
  },
  {
    themeKey: 'smotheredMate',
    title: 'Smothered Mate',
    definition: 'When the king is crushed by his own pieces',
  },
  {
    themeKey: 'zugzwang',
    title: 'Zugzwang',
    definition: 'When every choice ends badly',
  },
] as const satisfies readonly ThemeDefinition[];

export type ThemeDefinitionKey = (typeof THEME_DEFINITIONS)[number]['themeKey'];

export const KEY_TERM_DEFINITIONS = [
  {
    term: 'Check',
    definition: 'When your king is under attack and you must deal with it',
  },
  {
    term: 'Checkmate',
    definition: 'When the king is attacked and has no way to escape',
  },
  {
    term: 'Stalemate',
    definition: 'When you have no legal moves but are not in check — the game is a draw',
  },
  {
    term: 'Hanging Piece',
    definition: 'When a piece can be taken for free',
  },
  {
    term: 'Capture',
    definition: 'When you take an opponent’s piece off the board',
  },
  {
    term: 'Defend',
    definition: 'When you protect a piece so it cannot be taken safely',
  },
  {
    term: 'Sacrifice',
    definition: 'When you give up a piece on purpose to get something better',
  },
  {
    term: 'Castling',
    definition: 'When the king and rook jump to safety together in one special move',
  },
  {
    term: 'En Passant',
    definition: 'When a pawn captures another pawn that just skipped past it',
  },
  {
    term: 'Rank',
    definition: 'A row on the chessboard, numbered 1 to 8',
  },
  {
    term: 'File',
    definition: 'A column on the chessboard, lettered a to h',
  },
  {
    term: 'Blunder',
    definition: 'When you make a really bad mistake',
  },
  {
    term: 'Tempo',
    definition: 'When you gain time by making your opponent waste a move',
  },
  {
    term: 'Opposition',
    definition: 'When kings face each other with one square between them',
  },
] as const satisfies readonly KeyTermDefinition[];

export type KeyTermName = (typeof KEY_TERM_DEFINITIONS)[number]['term'];

/** Themes plus glossary terms in one list for shared lookups and docs. */
export const ALL_DEFINITIONS = [
  ...THEME_DEFINITIONS.map(theme => ({
    kind: 'theme' as const,
    key: theme.themeKey,
    title: theme.title,
    definition: theme.definition,
  })),
  ...KEY_TERM_DEFINITIONS.map(term => ({
    kind: 'term' as const,
    key: term.term,
    title: term.term,
    definition: term.definition,
  })),
] as const;

export function definitionForThemeKey(themeKey: string): string | undefined {
  return THEME_DEFINITIONS.find(theme => theme.themeKey === themeKey)?.definition;
}

export function definitionForTerm(term: string): string | undefined {
  const needle = term.trim().toLowerCase();
  return KEY_TERM_DEFINITIONS.find(entry => entry.term.toLowerCase() === needle)?.definition;
}
