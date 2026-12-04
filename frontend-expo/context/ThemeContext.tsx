import React, { createContext, useContext, useEffect, useState } from 'react';
import { Appearance, Platform } from 'react-native';
import { Themes, ArtThemes, Theme, ThemeName } from '@/constants/Themes';

export type ThemeContextType = {
  theme: Theme;
  /** Takes any string because theme names come back from the Shop's data; unknown names are ignored. */
  setTheme: (themeName: string) => void;
};

/**
 * Whether the window's interface style may be overridden to follow the app theme.
 *
 * iOS 26 is where liquid glass arrives, so it is both the first version that needs this and the
 * floor for it. `Platform.Version` is the iOS version string (for example `"26.5"`), so the
 * major number is what decides this.
 */
const SUPPORTS_THEMED_INTERFACE_STYLE =
  Platform.OS === 'ios' && parseInt(String(Platform.Version), 10) >= 26;

const isThemeName = (name: string): name is ThemeName =>
  Object.prototype.hasOwnProperty.call(Themes, name) || Object.prototype.hasOwnProperty.call(ArtThemes, name);

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [themeName, setThemeName] = useState<ThemeName>('default');
  const theme: Theme = themeName in Themes
    ? Themes[themeName as keyof typeof Themes]
    : ArtThemes[themeName as keyof typeof ArtThemes];

  // iOS renders native materials - the liquid glass tab bar, the keyboard, menus - in the
  // *window's* interface style, which `userInterfaceStyle: "automatic"` ties to the device
  // appearance. The app theme is picked in-app and is independent of that, so a dark theme on a
  // light device left the glass tab bar rendering white. Overriding the window's style puts the
  // native material on the same side as the theme, the same way `StatusBar` already follows it.
  //
  // Limited to the iOS versions that render the tab bar as liquid glass. Before iOS 26 the bar
  // is a plain blurred one that already sits on the themed screen background, so there is
  // nothing to correct and those versions keep their previous behaviour untouched.
  //
  // Android is left alone too: there this routes to `AppCompatDelegate.setDefaultNightMode`,
  // which can recreate the activity, and the Material tab bar already honours its themed
  // `backgroundColor`.
  useEffect(() => {
    if (!SUPPORTS_THEMED_INTERFACE_STYLE) return;

    Appearance.setColorScheme(theme.dark ? 'dark' : 'light');
  }, [theme.dark]);

  const setTheme = (themeName: string) => {
    if (isThemeName(themeName)) {
      setThemeName(themeName);
    } else {
      console.warn(`Invalid theme name: ${themeName}`);
    }
  };

  return (
    <ThemeContext.Provider value={{ theme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};