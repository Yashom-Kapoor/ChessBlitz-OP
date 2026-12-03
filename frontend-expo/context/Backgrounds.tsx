import { ImageBackground, ImageBackgroundProps, StyleSheet } from "react-native";
import { useTheme } from "./ThemeContext";
import { BlurView } from "expo-blur";
import { useIsTablet } from "@/hooks/useIsTablet";
import { modeColors } from "@/constants/Colors";
import type { Theme } from "@/constants/Themes";
import type { ReactNode } from "react";

const backgroundImages: { [key: string]: any } = {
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
export default backgroundImages;

export function BackgroundContext({ children, theme, ...rest }: { children: ReactNode; theme: Theme } & Omit<ImageBackgroundProps, 'source'>) {
  const isTablet = useIsTablet();

  return (
    <ImageBackground
      source={backgroundImages[theme.name] || null}
      style={{flex:1}}
      {...rest}
    >
      {backgroundImages[theme.name] && (<BlurView intensity={isTablet ? 30 : 20} style={{
        ...StyleSheet.absoluteFill,
        overflow: 'hidden',
        backgroundColor: modeColors(theme).veil,
      }}/>)}
      {children}
    </ImageBackground>
  );
}