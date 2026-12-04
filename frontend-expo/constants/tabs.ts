/**
 * The main tabs, in the order the tab bar shows them, with the colour each one lights up in
 * when it's the selected tab (DESIGN.md → Colors → the hue set).
 * `dark` reads on the dark themes' panel, `light` on the light themes' white panel.
 */
export const TAB_INFO = {
  lessons: { title: 'Lessons', color: { dark: '#FAEE7C', light: '#C99A00' } }, // yellow
  puzzles: { title: 'Puzzles', color: { dark: '#FF7A7A', light: '#D63A3A' } }, // red
  home: { title: 'Home', color: { dark: '#7C9BFF', light: '#3557E0' } }, // blue
  classroom: { title: 'Classroom', color: { dark: '#6EDC55', light: '#2E9B2E' } }, // green
  shop: { title: 'Shop', color: { dark: '#C98BFA', light: '#8A3FD1' } }, // purple
} as const;

export type TabName = keyof typeof TAB_INFO;

export const TAB_ROUTES = Object.keys(TAB_INFO) as TabName[];

/** A tab's colour for the current theme. */
export function tabColor(tab: TabName, dark: boolean): string {
  return dark ? TAB_INFO[tab].color.dark : TAB_INFO[tab].color.light;
}
