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

**Running the app:**
- Start it only with `npx expo start` (press `i`). This is the only way it runs.
- Don't build from Xcode, and don't run `npx expo run:ios` or `xcodebuild`. Those native builds crash at launch. If the installed dev client is missing or broken, ask the user instead of rebuilding.
- **Simulators:** use only **iPhone 18 Pro** and **iPad Pro 11-inch (M5)** unless the user says otherwise.

Don't hand-edit `ios/`. Native config goes in `app.config.js`.

## Rules

- **Design: read [DESIGN.md](DESIGN.md) before any UI work.** The core principles are consistency and spacing. Use filled Boxicons, radius 30 for boxes, `components/ui/ChunkyButton` for every button (solid color, a darker copy of its shape shifted down as the edge, no gradients), and Nunito (Black for titles and button labels, Bold for content).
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
- 2026-12-03 — The tabs' header (`TopBar`) is avatar + first name · stats, with no page title (the tab bar shows where you are). Page titles aren't in the content either; `PageHeading` is gone. The name shows only the first word.
- 2026-12-03 — Only pressable things are chunky. The rating rows are pressable now with a no-op `openThemePage`, so they keep the chunky look until theme pages exist.
- 2026-12-03 — `BottomBar` is shared by the tab bar and `PuzzleBar`. Pushed screens use `ScreenHeader` but keep `headerTransparent`, because the board sizing reads `useHeaderHeight`.
- 2026-12-03 — A native build (Xcode / `expo run:ios`) of the app traps with SIGTRAP in UIKit scene setup at launch, before any JS runs. Use the existing dev client with `npx expo start`.
- 2026-12-03 — The chunky edge is a darker copy of the face's shape shifted straight down, not a bottom border, so round buttons get a curved edge. `edge` overrides the depth.
- 2026-12-03 — Solving a puzzle no longer leaves the screen: `SolvedPrompt` offers Restart and Exit. A solve is posted once per screen; Restart or reset replays without re-posting. The Puzzles tab passes `animate` to the grid so a piece solved off-screen pops when the tab is back in view.
- 2026-12-03 — The landing page (`app/index.tsx`) is the sign-in screen, with Sign up and Continue as guest under it. `auth/log_in` is gone. The logo is `assets/images/brand/chessblitz_logo.svg`, shown by `AuthTitle`; tests that render it mock the SVG.
- 2026-12-03 — The puzzle bear is fixed just above the board (zIndex 1, under the bubble at 2). It no longer drops when the bubble expands. Out of hints, the hint button grays out until the next move; there's no "No more" label.
- 2026-12-03 — The selected tab lights up in its own color (`constants/tabs.ts`): Lessons yellow, Puzzles red, Home blue, Classroom green, Shop purple. Auth screens start the card under the header (`useHeaderHeight`) so the back button never overlaps it.
- 2026-12-03 — Shop theme tiles are ChunkyButtons in each theme's own color (`secondaryButton`), radius 30. Owned tiles leave the price row empty so names and boards line up; unowned show bolt + price (lock if unaffordable). No dark scrim over locked tiles.
- 2026-12-03 — iPad sizes live in `constants/Layout.ts`. The bars no longer scale with `tabletHomeScale` (iPad bottom bar ~145pt, was ~220). Puzzle boards reserve `useBottomBarMetrics().height`, not a fixed number.
- 2026-12-03 — Profile redesigned: header row with gear edit toggle, sectioned cards, red flat Sign out row; no Quit/delete-account until a backend endpoint exists.
