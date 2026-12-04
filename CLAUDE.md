# ChessBlitz — agent notes

A mobile chess-training app: puzzles, lessons, a classroom, and a theme shop. The full setup guide is in [README.md](README.md). This file covers what an agent needs every session, plus a running log.

## Where to work

| Folder | Status |
|---|---|
| `frontend-expo/` | **Active.** The app (Expo Router, React Native) |
| `new-backend/` | **Active.** The API (Flask + Supabase, port 5050) |
| `backend/`, `frontend-web/` | Dead or dormant. Don't edit or copy from these |
| `data/` | Notebooks for building puzzle datasets |

## Commands

```bash
cd new-backend && uv run backend          # API on :5050 (401 on /shop/prices = healthy)
cd frontend-expo && npx expo start        # dev server, press i
cd frontend-expo && npx tsc --noEmit      # typecheck before calling work done
cd frontend-expo && npm run lint
```

Only run `npx expo run:ios` again when a native dependency changes. Don't hand-edit `ios/`. Native config goes in `app.config.js`.

## Rules

- **Design: read [DESIGN.md](DESIGN.md) before any UI work.** The core principles are consistency and spacing. Use filled Boxicons, radius 30 for boxes, `components/ui/ChunkyButton` for every button (solid color, darker bottom edge, no gradients), and Nunito (Black for titles and button labels, Bold for content).
- **No hex literals in screens.** Colors come from `useTheme()`, `modeColors()`, or `constants/Colors.ts` / `constants/tabs.ts`. Hard-coded colors break the Shop themes.
- **No `fetch()` in screens.** Add a function to `frontend-expo/api/` and call that.
- **Server data lives in Context** (`UserContext`, `ShopContext`), not a screen's local state.
- **Never commit `.env`.**
- Branch as `yourname/what-it-does`. Don't commit `ios/` churn by accident.

## Keeping these files current

- **DESIGN.md** is the design source of truth. When you fix something on its *Known drift* list, remove that line. If you have to break a rule, add it to the list with the file name. When a rule changes, change it there first.
- **CLAUDE.md** (this file): when you learn something non-obvious (a gotcha, a decision, a convention), add a dated line to the log below. Keep each entry to one line. Delete entries that stop being true.

## Log

- 2026-12-03 — Added DESIGN.md from the team Figma style guide. Icons are decided as Boxicons filled (the app still uses SF Symbols and Material, which are listed as drift). Box radius is decided as 30.
- 2026-12-03 — Buttons now use `ChunkyButton`, modeled on the Puzzle Ratings rows. Pills and gradients are retired, which overrides the Figma guide's "buttons 100". Tests find buttons by `TouchableOpacity`, so ChunkyButton is built on it. Keep it that way, or update the test helpers together with it.
- 2026-12-03 — Auth and connection screens render outside `ThemeProvider`. Shared components there can't assume `useTheme()` works. ChunkyButton guards it and falls back to `Themes.default`.
