# Chess definitions

Kid-friendly blurbs used by puzzle themes and lessons. Source of truth in code:
`frontend-expo/constants/Definitions.ts`.

## Theme definitions

| Theme | themeKey | Definition |
| --- | --- | --- |
| Fork | `fork` | One move that attacks two pieces at the same time |
| Pin | `pin` | A piece that can’t move because something bigger is behind it |
| Promotion | `promotion` | A pawn that reaches the end and turns into a queen |
| Skewer | `skewer` | Attack a big piece so the one behind it can be taken |
| Back Rank | `backRankMate` | The king is stuck behind his own pawns and gets checkmated |
| Discovered Attack | `discoveredAttack` | Move one piece out of the way to show a surprise attack |
| Trapped Piece | `trappedPiece` | A piece with nowhere safe to run |
| Defender | `capturingDefender` | Take away the guard, then grab what it was protecting |
| Smothered Mate | `smotheredMate` | Checkmate when the king is blocked in by his own pieces |
| Zugzwang | `zugzwang` | It’s your turn, but every move makes things worse |

Puzzle UI shows the Defender theme as **Removing Defender**.

## Other key terms

| Term | Definition |
| --- | --- |
| Check | The king is under attack and has to get safe |
| Checkmate | The king is attacked and can’t escape — you win! |
| Stalemate | No moves left, but the king isn’t in check — it’s a draw |
| Hanging Piece | A piece you can take for free |
| Capture | Taking an enemy piece by landing on its square |
| Defend | Protecting a piece or square so it stays safe |
| Sacrifice | Giving up a piece on purpose to win something better |
| Castling | A special move where the king and rook jump to safety together |
| En Passant | A special pawn capture after the other pawn jumps two squares |
| Rank | A row across the board (the numbers 1–8) |
| File | A column up and down the board (the letters a–h) |
| Blunder | A big mistake that loses a piece or the game |
| Tempo | Making the other player waste a turn |
| Opposition | Two kings facing each other with one square in between |

## Helpers

- `ALL_DEFINITIONS` — themes and key terms together
- `definitionForThemeKey(themeKey)` — look up a theme blurb
- `definitionForTerm(term)` — look up a glossary blurb
