# Chess definitions

Kid-friendly blurbs used by puzzle themes and lessons. Source of truth in code:
`frontend-expo/constants/Definitions.ts`.

## Theme definitions

| Theme | themeKey | Definition |
| --- | --- | --- |
| Fork | `fork` | When one move hits two pieces at once |
| Pin | `pin` | When a piece cannot move without losing more |
| Promotion | `promotion` | When a pawn reaches the end and becomes powerful |
| Skewer | `skewer` | When you are stuck defending another piece |
| Back Rank | `backRankMate` | When the king is trapped behind a wall |
| Discovered Attack | `discoveredAttack` | When stepping aside reveals a hidden attack |
| Trapped Piece | `trappedPiece` | When a piece has nowhere safe to run |
| Defender | `capturingDefender` | When you take away the piece keeping another safe |
| Smothered Mate | `smotheredMate` | When the king is crushed by his own pieces |
| Zugzwang | `zugzwang` | When every choice ends badly |

Puzzle UI shows the Defender theme as **Removing Defender**.

## Other key terms

| Term | Definition |
| --- | --- |
| Check | When your king is under attack and you must deal with it |
| Checkmate | When the king is attacked and has no way to escape |
| Stalemate | When you have no legal moves but are not in check — the game is a draw |
| Hanging Piece | When a piece can be taken for free |
| Capture | When you take an opponent’s piece off the board |
| Defend | When you protect a piece so it cannot be taken safely |
| Sacrifice | When you give up a piece on purpose to get something better |
| Castling | When the king and rook jump to safety together in one special move |
| En Passant | When a pawn captures another pawn that just skipped past it |
| Rank | A row on the chessboard, numbered 1 to 8 |
| File | A column on the chessboard, lettered a to h |
| Blunder | When you make a really bad mistake |
| Tempo | When you gain time by making your opponent waste a move |
| Opposition | When kings face each other with one square between them |

## Helpers

- `ALL_DEFINITIONS` — themes and key terms together
- `definitionForThemeKey(themeKey)` — look up a theme blurb
- `definitionForTerm(term)` — look up a glossary blurb
