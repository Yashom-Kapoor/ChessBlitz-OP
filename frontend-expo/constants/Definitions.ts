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
    definition: 'One move that attacks two pieces at the same time',
  },
  {
    themeKey: 'pin',
    title: 'Pin',
    definition: "A piece that can't move because something bigger is behind it",
  },
  {
    themeKey: 'promotion',
    title: 'Promotion',
    definition: 'A pawn that reaches the end and turns into a queen',
  },
  {
    themeKey: 'skewer',
    title: 'Skewer',
    definition: 'Attack a big piece so the one behind it can be taken',
  },
  {
    themeKey: 'backRankMate',
    title: 'Back Rank',
    definition: 'The king is stuck behind his own pawns and gets checkmated',
  },
  {
    themeKey: 'discoveredAttack',
    title: 'Discovered Attack',
    definition: 'Move one piece out of the way to show a surprise attack',
  },
  {
    themeKey: 'trappedPiece',
    title: 'Trapped Piece',
    definition: 'A piece with nowhere safe to run',
  },
  {
    themeKey: 'capturingDefender',
    title: 'Defender',
    definition: 'Take away the guard, then grab what it was protecting',
  },
  {
    themeKey: 'smotheredMate',
    title: 'Smothered Mate',
    definition: 'Checkmate when the king is blocked in by his own pieces',
  },
  {
    themeKey: 'zugzwang',
    title: 'Zugzwang',
    definition: "It's your turn, but every move makes things worse",
  },
] as const satisfies readonly ThemeDefinition[];

export type ThemeDefinitionKey = (typeof THEME_DEFINITIONS)[number]['themeKey'];

export const KEY_TERM_DEFINITIONS = [
  {
    term: 'Check',
    definition: 'The king is under attack and has to get safe',
  },
  {
    term: 'Checkmate',
    definition: "The king is attacked and can't escape — you win!",
  },
  {
    term: 'Stalemate',
    definition: "No moves left, but the king isn't in check — it's a draw",
  },
  {
    term: 'Hanging Piece',
    definition: 'A piece you can take for free',
  },
  {
    term: 'Capture',
    definition: 'Taking an enemy piece by landing on its square',
  },
  {
    term: 'Defend',
    definition: 'Protecting a piece or square so it stays safe',
  },
  {
    term: 'Sacrifice',
    definition: 'Giving up a piece on purpose to win something better',
  },
  {
    term: 'Castling',
    definition: 'A special move where the king and rook jump to safety together',
  },
  {
    term: 'En Passant',
    definition: 'A special pawn capture after the other pawn jumps two squares',
  },
  {
    term: 'Rank',
    definition: 'A row across the board (the numbers 1–8)',
  },
  {
    term: 'File',
    definition: 'A column up and down the board (the letters a–h)',
  },
  {
    term: 'Blunder',
    definition: 'A big mistake that loses a piece or the game',
  },
  {
    term: 'Tempo',
    definition: 'Making the other player waste a turn',
  },
  {
    term: 'Opposition',
    definition: 'Two kings facing each other with one square in between',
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
