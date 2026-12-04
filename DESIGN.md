---
name: ChessBlitz
description: A dark-first mobile chess-training app. Puzzles, lessons, a classroom, and a themeable shop.
colors:
  primary: "#2B2D3A"
  secondary: "#464A62"
  accent: "#FAEE7C"
  background: "#25262E"
  gray-light: "#DCDCDC"
  gray-mid: "#BDBDBD"
  gray-dark: "#9A9A9A"
  red: "#F25555"
  orange: "#FFA43A"
  yellow: "#FAEE7C"
  green: "#5DD141"
  sky: "#5ED1F2"
  blue: "#4C6EF5"
  purple: "#B65CF5"
typography:
  title:
    fontFamily: "Nunito"
    fontSize: "32px"
    fontWeight: 900
    lineHeight: "45px"
  h1:
    fontFamily: "Nunito"
    fontSize: "30px"
    fontWeight: 900
    lineHeight: "35px"
  h2:
    fontFamily: "Nunito"
    fontSize: "22px"
    fontWeight: 700
    lineHeight: "30px"
  label:
    fontFamily: "Nunito"
    fontSize: "16px"
    fontWeight: 900
    lineHeight: "22px"
  button:
    fontFamily: "Nunito"
    fontSize: "20px"
    fontWeight: 900
    lineHeight: "26px"
  body:
    fontFamily: "Nunito"
    fontSize: "14px"
    fontWeight: 700
    lineHeight: "20px"
rounded:
  box: "30px"
  button-sm: "16px"
  button-md: "22px"
  button-lg: "28px"
spacing:
  phone: "20px"
  tablet: "30px"
components:
  card:
    backgroundColor: "{colors.secondary}"
    rounded: "{rounded.box}"
    padding: "20px"
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.primary}"
    typography: "{typography.button}"
    rounded: "{rounded.button-md}"
    height: "58px"
  button-blue:
    backgroundColor: "{colors.blue}"
    textColor: "#FFFFFF"
    typography: "{typography.button}"
    rounded: "{rounded.button-md}"
    height: "58px"
  button-danger:
    backgroundColor: "{colors.red}"
    textColor: "#FFFFFF"
    typography: "{typography.button}"
    rounded: "{rounded.button-sm}"
    height: "44px"
---

# ChessBlitz Design System

> **Read this before you make something.**

## Overview

Two principles decide everything here: **CONSISTENCY** and **SPACING**.

- **Consistency:** every color, icon, radius, and weight follows one rule, used the same way on every screen. If something new doesn't fit a rule below, change the rule in this file first and then use it everywhere. Don't make a one-off.
- **Spacing:** give things room. Use padding to cut visual overload. When unsure, add space and remove a feature.

The app is **dark-first**. The tokens above come from the `default` theme. The Shop sells about 21 themes that recolor the whole app, so **screens read every color through `useTheme()`** (`frontend-expo/context/ThemeContext.tsx`, values in `frontend-expo/constants/Themes.ts`). The hex values here describe the default look. Don't paste them into components.

The surface is **Operate** (app UI): scanability and native expectations come before expression. Brand shows in the details: the yellow accent, Nunito Black titles, and round shapes.

## Colors

**Keep the brand color simple** while the main theme is dark, and use each color under one fixed rule.

| Role | Default | Theme key | Use |
|---|---|---|---|
| Primary | `#2B2D3A` | `primaryButton` / `onAccent` | Dark buttons, and text on the accent |
| Secondary | `#464A62` | `panel` | Top bar, tab bar, cards |
| Accent | `#FAEE7C` | `accent` | The one highlight: selected tab, Home's big tiles, "you" on the leaderboard |
| Background | `#25262E` | `background` | Page |

**Gray** comes in three shades (light, mid, dark) for neutral surfaces, disabled states, and secondary text.

**The hue set** (red, orange, yellow, green, sky, blue, purple) is fixed. Each hue keeps one meaning across the app:

- **Red**: wrong move, danger, required field (`modeColors().danger`, `RETRY_BUTTON`, `AUTH.required`)
- **Green**: success or solved (`SUCCESS`); Puzzles tab
- **Yellow**: accent; Classroom tab; gold medal
- **Blue**: the Rated Puzzles board (`RATED_BOARD_COLOR`)
- **Sky / teal**: Lessons and Shop tabs
- **Purple**: Home tab
- **Orange**: reserved; give it a meaning here before you use it

Per-tab colors live in `frontend-expo/constants/tabs.ts`. Colors that don't change between themes (medals, scrims, board, auth screens) live in `frontend-expo/constants/Colors.ts`. **A new color goes in one of those files with a comment that says what it means. Never put a hex literal in a screen.**

## Typography

One family: **Nunito**. Weight carries the hierarchy:

| Weight | Use |
|---|---|
| **Black (900)** | Titles, labels, button labels |
| **Bold (700)** | Content and body copy |

Take text styles from `GlobalStyle(theme, isTablet)` (`frontend-expo/context/GlobalStyle.tsx`): `title`, `h1` to `h6`, `p`, `b`. Every size there scales up on tablet (the YAML shows phone values). Don't set `fontSize` inline.

## Layout

- **Give some space.** Padding is there to reduce visual overload. Line things up by eye when a number doesn't work, but start from the spacing tokens: **20 on phone, 30 on tablet** for screen padding and gaps between blocks (`scrollContainer` / `gapContainer`).
- **Leave room for system UI**: safe areas, the fixed top bar, and the tab bar. Content scrolls under fixed bars. Its first and last items must still be reachable and readable where they rest on a normal screen, not only at the very bottom.
- **Information architecture** is fixed: **Lessons · Puzzles · Home · Classroom · Shop**, plus Profile (`frontend-expo/constants/tabs.ts`).
  - Don't mix features between menus. Each tab owns its features.
  - Group features page by page.
  - Don't add a feature unless it's needed. Leave it out for later.
  - Think minimal.

## Shapes

Round edges everywhere.

| Shape | Radius |
|---|---|
| Box (card, panel, tile, sheet) | **30** |
| Button | **Rounded rectangle** by size: sm 16 / md 22 / lg 28 on phone (20 / 28 / 36 on tablet). This replaces the Figma guide's pill (100). |

Small inner details like progress bars and chips may go smaller, but they should look round, not square.

## Components

- **Icons: [Boxicons](https://boxicons.com), filled style.** Filled reads better on dark backgrounds. Use one icon family only. Don't mix in SF Symbols, Material, FontAwesome, or Ionicons in new work.
- **Cards** use the `panel` color with radius 30 and phone/tablet padding.
- **Buttons: use `ChunkyButton`** (`frontend-expo/components/ui/ChunkyButton.tsx`). It's modeled on the Puzzle Ratings rows, and every button in the app is built from it:
  - **One solid, fun color** for the face. Pick a meaningful hue: the accent for the main action on a screen, blue for Rated Puzzles, `DANGER_BUTTON` red for log out and unenroll, a theme's own color in the Shop. **No gradients.** The yellow-to-green auth gradient and the red retry gradient were removed on 2026-12-03.
  - **A little 3D:** a darker bottom edge (`darken(face, EDGE_DARKEN)`, 6px on phone, 8px on tablet, 4/5 for `sm`). Pressing sinks the face onto the edge and fires a light haptic. The button's footprint never changes, so nothing around it moves.
  - **Nunito Black** label. Text is white on a colored face and `onAccent` on the accent. Pass `textColor` when the face is light, for example dark text on the auth yellow.
  - **Sizes:** `sm` (44pt, inline in forms), `md` (58pt, the default), `lg` (104pt, a row-sized button like the rating rows). Text alignment can vary: `align="left"` for row-style buttons with a trailing element.
  - Disabled is 50% opacity. Loading swaps the label for a spinner in the label color.
  - **Not a ChunkyButton:** segmented toggles (Shop's Board/Piece switcher), inline text links ("Continue without an account", "Use account name"), glass toolbar icons (`CustomPuzzleButton`), the chessboard promotion picker.
- Reuse what's there before building something new: `TabPage`, `PageHeading`, `TopBar`, `GlassBlurView`, and `ThemeBackground` in `frontend-expo/components/`.

## Do's and Don'ts

**Do**
- Get colors from `useTheme()` / `modeColors()` and text from `GlobalStyle`.
- Use radius 30 for boxes and `ChunkyButton` for buttons.
- Use filled Boxicons.
- Add space before you add decoration.
- Check new screens in a dark theme *and* the `light` theme.

**Don't**
- Hard-code hex values. They break the Shop themes.
- Use gradients on buttons, or gradient text. Fills are solid. The only gradients allowed are the header fade and the theme backgrounds behind content.
- Mix icon families.
- Add a feature to a tab it doesn't belong to.
- Invent a new radius, weight, or hue meaning without updating this file.

## Known drift

The code that existed before these rules was written. These are the gaps. Fix them as you touch the files, and remove each line once it's fixed.

- **Icons:** the app uses SF Symbols via `components/ui/IconSymbol.tsx` / `SymbolView` (tab bar, `PageHeading`, `demo_puzzle`). MaterialIcons, MaterialCommunityIcons, FontAwesome6, and Ionicons appear in `app/(tabs)/puzzles.tsx`, `app/(tabs)/shop.tsx`, `components/GuestLocked.tsx`, `components/ConnectionAlert.tsx`, `components/home/LeaderboardCard.tsx`, `components/puzzles/{ThemeRatingsList,WrongMovePrompt,PuzzleOptions}.tsx`. Target: Boxicons filled.
- **Radii:** the values in use are 20 / 24 / 12 / 10 / 50 / 4 / 2 instead of 30 and pill. Affected: `app/(tabs)/puzzles.tsx`, `app/(tabs)/shop.tsx`, `app/lessons/[lesson].tsx`, `app/profile.tsx`, `components/CheckerPreview.tsx`, `components/home/GoalCard.tsx`, `components/profile/{ClassroomMembership,LeaderboardName}.tsx`, `components/puzzles/{ChessboardDemo,CustomPuzzleButton,PuzzleBar,PuzzleOptions,ThemePuzzleGrid}.tsx`. `GlobalStyle.flexButton` / `flexBigButton` also use 20 on phone.
- **Buttons not on `ChunkyButton` yet:**
  - The Edit Profile glass button in `app/profile.tsx`.
  - The lesson play/lock button in `components/lessons/LessonBubble.tsx`.
  - Lesson page arrows in `app/lessons/[lesson].tsx` and `components/puzzles/LessonPuzzle.tsx`.
  - Shop's segmented switcher (radius 30, outlined) is a toggle, not a button, but it should still pick up the chunky look's colors and weight.
- **Inline colors outside the constants:** `rgba(...)` in `app/(tabs)/shop.tsx` (lock overlay, price text shadow, lock icon), `components/chess/Chessboard.tsx` (move and check highlights). Move them into `constants/Colors.ts`.
- **Shop tiles:** radius 16 (`TILE_RADIUS`) and 12 instead of 30. The price uses a hard 2×3 text shadow with blur 1.
- **Inline type:** `fontSize` and `fontFamily` are set inline instead of through `GlobalStyle` in `app/(tabs)/puzzles.tsx`, `app/profile.tsx`, and `components/chess/Chessboard.tsx`.
- **Typography:** `GlobalStyle.h3` uses `NunitoSemiBoldItalic`, and `h1` is 800 instead of Black. Some styles leave out a weight entirely (`p`, `link`, `bullet`), so they render Regular instead of Bold.
