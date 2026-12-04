import type { ReactNode } from 'react';
import { ImageBackground, ImageBackgroundProps, ImageSourcePropType, StyleSheet } from 'react-native';
import { BlurView } from 'expo-blur';
import { useTheme } from '@/context/ThemeContext';
import { useIsTablet } from '@/hooks/useIsTablet';
import { modeColors } from '@/constants/Colors';
import type { ArtThemes } from '@/constants/Themes';

/** The picture behind each art theme. Other themes have none and show their solid `background`. */
export const THEME_BACKGROUNDS: Record<keyof typeof ArtThemes, ImageSourcePropType> = {
  winter: require('@/assets/images/backgrounds/winter.png'),
  summer: require('@/assets/images/backgrounds/summer.png'),
  spring: require('@/assets/images/backgrounds/spring.png'),
  autumn: require('@/assets/images/backgrounds/autumn.png'),
  vaporWave: require('@/assets/images/backgrounds/vaporWave.png'),
  space: require('@/assets/images/backgrounds/space.png'),
  pixel: require('@/assets/images/backgrounds/pixel.png'),
  darkFantasy: require('@/assets/images/backgrounds/darkFantasy.png'),
  spooky: require('@/assets/images/backgrounds/spooky.png'),
  metroCity: require('@/assets/images/backgrounds/metroCity.png'),
  valentine: require('@/assets/images/backgrounds/valentine.png'),
};

/** A theme's background picture, or undefined for a theme without one. */
export function themeBackground(themeName: string): ImageSourcePropType | undefined {
  return Object.prototype.hasOwnProperty.call(THEME_BACKGROUNDS, themeName)
    ? THEME_BACKGROUNDS[themeName as keyof typeof THEME_BACKGROUNDS]
    : undefined;
}

type Props = { children?: ReactNode } & Omit<ImageBackgroundProps, 'source'>;

/**
 * Fills its space with the current theme's background: the art theme's picture, softened by a blur
 * and a veil, or the theme's solid `background` colour.
 */
export default function ThemeBackground({ children, style, ...rest }: Props) {
  const { theme } = useTheme();
  const isTablet = useIsTablet();
  const picture = themeBackground(theme.name);

  return (
    <ImageBackground source={picture} style={[styles.fill, { backgroundColor: theme.background }, style]} {...rest}>
      {picture && (
        <BlurView intensity={isTablet ? 30 : 20}
          style={[StyleSheet.absoluteFill, styles.veil, { backgroundColor: modeColors(theme).veil }]} />
      )}
      {children}
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  veil: { overflow: 'hidden' },
});
