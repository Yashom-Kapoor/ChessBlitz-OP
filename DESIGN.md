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
| Accent | `#FAEE7C` | `accent` | The one highlight: Home's big tiles, "you" on the leaderboard |
| Background | `#25262E` | `background` | Page |

**Gray** comes in three shades (light, mid, dark) for neutral surfaces, disabled states, and secondary text.

**The hue set** (red, orange, yellow, green, sky, blue, purple) is fixed. Each hue keeps one meaning across the app:

- **Red**: wrong move, danger, required field (`modeColors().danger`, `RETRY_BUTTON`, `AUTH.required`); Puzzles tab
- **Green**: success or solved (`SUCCESS`); Classroom tab
- **Yellow**: accent; Lessons tab; gold medal
- **Blue**: Home tab; Rated Puzzles actions (`RATED_BOARD_COLOR`: claim, retry, loading). The board's pieces themselves are an exception: a checkerboard of two close red tints (`RATED_BOARD_PIECES`), by request, and only in that board art. A solved piece pops off to show the recess behind it.
- **Sky / teal**: no fixed meaning yet
- **Purple**: Shop tab and the Shop's own controls (`SHOP_PURPLE`)
- **Orange**: reserved; give it a meaning here before you use it

Per-tab colors live in `frontend-expo/constants/tabs.ts`. The tab bar shows the selected tab in its own color, with a lighter tint on dark themes and a deeper one on light themes. Colors that don't change between themes (medals, scrims, board, auth screens) live in `frontend-expo/constants/Colors.ts`. **A new color goes in one of those files with a comment that says what it means. Never put a hex literal in a screen.**

## Typography

One family: **Nunito**. Weight carries the hierarchy:

| Weight | Use |
|---|---|
| **Black (900)** | Titles, labels, button labels |
| **Bold (700)** | Content and body copy |

Take text styles from `GlobalStyle(theme, isTablet)` (`frontend-expo/context/GlobalStyle.tsx`): `title`, `h1` to `h6`, `p`, `b`. Every size there scales up on tablet (the YAML shows phone values). Don't set `fontSize` inline.

## Layout

- **Give some space.** Padding is there to reduce visual overload. Line things up by eye when a number doesn't work, but start from the spacing tokens: **20 on phone, 30 on tablet** for screen padding and gaps between blocks (`scrollContainer` / `gapContainer`).
- **Tablet sizes come from `layout(isTablet)`** (`frontend-expo/constants/Layout.ts`), not new inline `isTablet ? a : b` pairs.
- **Leave room for system UI**: safe areas, the fixed top bar, and the tab bar. Content scrolls under fixed bars. Its first and last items must still be reachable and readable where they rest on a normal screen, not only at the very bottom.
- **Information architecture** is fixed: **Lessons · Puzzles · Home · Classroom · Shop**, plus Profile (`frontend-expo/constants/tabs.ts`).
  - Don't mix features between menus. Each tab owns its features.
  - Group features page by page.
  - Don't add a feature unless it's needed. Leave it out for later.
  - Think minimal.

### Header and footer

Every screen has the same frame: a solid header at the top and a solid footer at the bottom, both in the theme's `panel` color. No floating glass bars.

- **Header.** On the tabs it's `TopBar`: **avatar and first name on the left, stats on the right**. The name is only the first word of the user's name, falling back to their leaderboard name, then "Guest". On screens pushed over the tabs (puzzles, lessons, profile) it's `ScreenHeader`: a back arrow, then a centered title. Both use safe area top + 10 and a hairline border below.
- **No page titles on the tabs**, in the header or the content. The selected tab in the bottom bar already says where you are. Pushed screens show a plain centered title in `ScreenHeader`.
- **Footer.** It's `BottomBar` (`components/BottomBar.tsx`), shared by the main tab bar and the puzzle action bar (`PuzzleBar`) so the two can't drift apart. Each item is a filled icon over a 12pt Nunito Bold label (scaled up on tablet), with **14pt (phone) / 22pt (tablet) of padding above the icons**. Phone and tablet sizes for the header and footer live in `constants/Layout.ts` (`layout(isTablet)`); TopBar and ScreenHeader share one height. The selected tab uses the accent. Disabled items are at 35% opacity.

## Shapes

Round edges everywhere.

| Shape | Radius |
|---|---|
| Box (card, panel, tile, sheet) | **30** |
| Button | **Rounded rectangle** by size: sm 16 / md 22 / lg 28 on phone (20 / 28 / 36 on tablet). This replaces the Figma guide's pill (100). |

Small inner details like progress bars and chips may go smaller, but they should look round, not square.

## Components

- **Icons: [Boxicons](https://boxicons.com), filled style.** Filled reads better on dark backgrounds. Use one icon family only. Don't mix in SF Symbols, Material, FontAwesome, or Ionicons in new work. The filled set in `components/home/HomeIcon.tsx` is the one to use and extend: tab icons plus `arrowLeft`, `arrowRight`, `check`, `play`, `lock`, `hint`, `undo`, `redo`, `reset`, `more`, `person`, `mail`, `settings`, `trophy`, `bell`, and `signOut`.
- **Cards** use the `panel` color with radius 30 and phone/tablet padding.
- **Only pressable things are chunky.** If it's chunky, a tap must do something. If a tap does nothing, it's flat (a card or a plain row). The Puzzle Ratings rows count as pressable: they'll open each theme, and for now they sink on tap and go nowhere (`openThemePage` in `ThemeRatingsList.tsx`).
- **Buttons: use `ChunkyButton`** (`frontend-expo/components/ui/ChunkyButton.tsx`). It's modeled on the Puzzle Ratings rows, and every button in the app is built from it:
  - **One solid, fun color** for the face. Pick a meaningful hue: the accent for the main action on a screen, blue for Rated Puzzles, `DANGER_BUTTON` red for unenroll, a theme's own color in the Shop. **No gradients.** The yellow-to-green auth gradient and the red retry gradient were removed on 2026-12-03.
  - **A little 3D:** the edge is a darker copy of the face's own shape (`darken(face, EDGE_DARKEN)`) shifted straight down: 6px on phone, 8px on tablet, 4/5 for `sm`. It is not a bottom border, so corners don't slope and round buttons get a curved edge. `edge` sets a deeper one (the lesson nodes use 10/14). Pressing slides the face down onto the edge and fires a light haptic. The button's footprint never changes, so nothing around it moves.
  - **Nunito Black** label. Text is white on a colored face and `onAccent` on the accent. Pass `textColor` when the face is light, for example dark text on the auth yellow.
  - **Sizes:** `sm` (44pt, inline in forms), `md` (58pt, the default), `lg` (104pt, a row-sized button like the rating rows). Text alignment can vary: `align="left"` for row-style buttons with a trailing element.
  - `icon` + `iconPosition` (`start`/`end`) for arrows: Previous has a left arrow at the start, Next a right arrow at the end. `fill` + `radius` make shaped buttons like the round lesson nodes on the map.
  - Disabled is 50% opacity. Loading swaps the label for a spinner in the label color.
  - **Not a ChunkyButton:** segmented toggles (`components/ui/SegmentedToggle`, the Shop's Board/Piece switcher: a panel track whose selected option is a solid face on a darker edge, Nunito Black labels), inline text links ("Continue without an account", "Use account name"), bottom bar items (`BottomBarItem`), the chessboard promotion picker, the Profile Sign out row (a flat red `DANGER_BUTTON` row).
- **Section label:** a filled icon beside a Black label, sitting above a card. Profile uses it for My Progress, Notifications, Leaderboard name, and Classroom.
- Reuse what's there before building something new: `TabPage`, `TopBar`, `ScreenHeader`, `BottomBar`, `GlassBlurView`, and `ThemeBackground` in `frontend-expo/components/`.

## Do's and Don'ts

**Do**
- Get colors from `useTheme()` / `modeColors()` and text from `GlobalStyle`.
- Use radius 30 for boxes and `ChunkyButton` for buttons.
- Use filled Boxicons.
- Add space before you add decoration.
- Check new screens in a dark theme *and* the `light` theme.

**Don't**
- Hard-code hex values. They break the Shop themes.
- Use gradients on buttons, or gradient text. Fills are solid. The only gradients allowed are the theme backgrounds behind content. Headers and footers are solid.
- Mix icon families.
- Add a feature to a tab it doesn't belong to.
- Invent a new radius, weight, or hue meaning without updating this file.

## Known drift

The code that existed before these rules was written. These are the gaps. Fix them as you touch the files, and remove each line once it's fixed.

- **Icons:** the app uses SF Symbols via `components/ui/IconSymbol.tsx` / `SymbolView` (`demo_puzzle`). MaterialIcons, MaterialCommunityIcons, FontAwesome6, and Ionicons appear in `app/(tabs)/puzzles.tsx`, `components/GuestLocked.tsx`, `components/ConnectionAlert.tsx`, `components/home/LeaderboardCard.tsx`, `components/puzzles/{ThemeRatingsList,WrongMovePrompt,PuzzleOptions}.tsx`. Target: Boxicons filled.
- **Radii:** the values in use are 20 / 24 / 12 / 10 / 50 / 4 / 2 instead of 30 and pill. Affected: `app/(tabs)/puzzles.tsx`, `app/lessons/[lesson].tsx`, `components/home/GoalCard.tsx`, `components/profile/{ClassroomMembership,LeaderboardName}.tsx`, `components/puzzles/{ChessboardDemo,PuzzleOptions,ThemePuzzleGrid}.tsx`. `GlobalStyle.flexButton` / `flexBigButton` also use 20 on phone.
- **Glass left over:** the hint bubble in `components/puzzles/LessonPuzzle.tsx` still uses `GlassBlurView`.
- **Inline colors outside the constants:** `rgba(...)` in `components/chess/Chessboard.tsx` (move and check highlights). Move them into `constants/Colors.ts`.
- **Inline type:** `fontSize` and `fontFamily` are set inline instead of through `GlobalStyle` in `app/(tabs)/puzzles.tsx` and `components/chess/Chessboard.tsx`.
- **Typography:** `GlobalStyle.h3` uses `NunitoSemiBoldItalic`, and `h1` is 800 instead of Black. Some styles leave out a weight entirely (`p`, `link`, `bullet`), so they render Regular instead of Bold.
