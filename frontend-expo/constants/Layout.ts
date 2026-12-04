/**
 * Phone and tablet sizes in one place (DESIGN.md → Layout). Screens read these instead of writing
 * their own `isTablet ? a : b` pairs, so the iPad stays in proportion everywhere at once.
 * Home draws its own scaled design (`components/home/layout.ts`) and keeps that.
 */
export function layout(isTablet: boolean) {
  return {
    page: {
      /** Space above a tab page's content. */
      top: isTablet ? 40 : 24,
      /** Space either side of a page's content. */
      horizontal: isTablet ? 36 : 20,
      bottom: 40,
      /** Between the page's intro line and the content under it. */
      belowHeading: isTablet ? 32 : 24,
      /** Between blocks on a page (DESIGN.md's spacing tokens). */
      gap: isTablet ? 30 : 20,
      /** Inside a card or row. */
      cardPadding: isTablet ? 24 : 20,
      /** The widest a page's content gets; wider screens centre it. */
      maxWidth: 760,
      /** The Puzzles tab's rated board: small enough on iPad that Puzzle Ratings shows under it. */
      boardMaxWidth: isTablet ? 440 : 580,
    },
    /** The header across the tabs (TopBar) and on pushed screens (ScreenHeader): one height. */
    header: {
      /** Added to the top safe area. */
      paddingTop: isTablet ? 14 : 10,
      paddingBottom: isTablet ? 16 : 12,
      paddingHorizontal: isTablet ? 36 : 20,
      avatar: isTablet ? 64 : 36,
      /** The name and stats in TopBar. */
      fontSize: isTablet ? 31 : 16,
      /** ScreenHeader's centred title. */
      titleSize: isTablet ? 32 : 20,
      iconSize: isTablet ? 38 : 23,
      backIconSize: isTablet ? 38 : 26,
      /** ScreenHeader's back button box, mirrored on the right so the title is centred. */
      sideButton: isTablet ? 64 : 44,
    },
    /** The footer: the tab bar and the puzzle action bar (BottomBar). */
    footer: {
      iconSize: isTablet ? 52 : 32,
      fontSize: isTablet ? 19 : 12,
      lineHeight: isTablet ? 26 : 16,
      gap: isTablet ? 8 : 4,
      paddingTop: isTablet ? 22 : 14,
      /** Added to the bottom safe area. */
      extraBottom: isTablet ? 14 : 5,
      paddingSide: isTablet ? 24 : 0,
    },
  };
}

export type Layout = ReturnType<typeof layout>;
