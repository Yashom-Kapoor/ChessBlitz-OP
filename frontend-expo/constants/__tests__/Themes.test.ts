import { ArtThemes, Themes } from '@/constants/Themes';
import { contrastRatio } from '@/utils/color';

const allThemes = Object.values({ ...Themes, ...ArtThemes });

// WCAG AA: 4.5 for body text, 3 for large text and icons.
describe.each(allThemes.map(theme => [theme.name, theme] as const))('%s theme', (_name, theme) => {
  test('text on the top bar, tab bar and cards is readable', () => {
    expect(contrastRatio(theme.primaryText, theme.panel)).toBeGreaterThanOrEqual(4.5);
  });

  test('labels on accent tiles are readable', () => {
    expect(contrastRatio(theme.onAccent, theme.accent)).toBeGreaterThanOrEqual(4.5);
  });

  test('the selected tab and "you" row stand out on the panel', () => {
    expect(contrastRatio(theme.accent, theme.panel)).toBeGreaterThanOrEqual(3);
  });

  test('the panel is distinguishable from the page', () => {
    expect(contrastRatio(theme.panel, theme.background)).toBeGreaterThan(1.05);
  });
});
