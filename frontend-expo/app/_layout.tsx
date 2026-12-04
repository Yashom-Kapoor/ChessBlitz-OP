import { useFonts } from 'expo-font';
import { Stack, useLocalSearchParams, useNavigation, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ThemeProvider, useTheme } from '@/context/ThemeContext';
import { UserProvider, useUser } from '@/context/UserContext';
import { ShopProvider } from '@/context/ShopContext';
import { PuzzleSettingsProvider } from '@/context/PuzzleSettingsContext';
import { PuzzleBoardProvider } from '@/context/PuzzleBoardContext';
import { getFocusedRouteNameFromRoute } from "expo-router/react-navigation";
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import GlobalStyle from '@/context/GlobalStyle';
import { LinearGradient } from 'expo-linear-gradient';
import ScreenHeader from '@/components/ScreenHeader';
import GlassBlurView from '@/components/GlassBlurView';
import { ScreenStackHeaderBackButtonImage } from 'react-native-screens';
import { useIsTablet } from '@/hooks/useIsTablet';
import ConnectionGate from '@/components/ConnectionGate';
import { modeColors } from '@/constants/Colors';
import { isDarkColor } from '@/utils/color';

// Prevent the splash screen from auto-hiding before asset loading is complete.
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const isTablet = useIsTablet();

  const [loaded] = useFonts({
    Nunito: require('../assets/fonts/Nunito.ttf'),
    NunitoBlackItalic: require('../assets/fonts/Nunito-BlackItalic.ttf'),
    NunitoBoldItalic: require('../assets/fonts/Nunito-BoldItalic.ttf'),
    NunitoExtraBoldItalic: require('../assets/fonts/Nunito-ExtraBoldItalic.ttf'),
    NunitoExtraLightItalic: require('../assets/fonts/Nunito-ExtraLightItalic.ttf'),
    NunitoItalic: require('../assets/fonts/Nunito-Italic.ttf'),
    NunitoLightItalic: require('../assets/fonts/Nunito-LightItalic.ttf'),
    NunitoMediumItalic: require('../assets/fonts/Nunito-MediumItalic.ttf'),
    NunitoSemiBoldItalic: require('../assets/fonts/Nunito-SemiBoldItalic.ttf'),
  });

  useEffect(() => {
    if (loaded) {
      SplashScreen.hideAsync();
    }
  }, [loaded]);

  if (!loaded) {
    return null;
  }

  return (
    <ThemeProvider>
      <UserProvider>
        <PuzzleSettingsProvider>
          <SessionRoot isTablet={isTablet} />
        </PuzzleSettingsProvider>
      </UserProvider>
    </ThemeProvider>
  );
}

function SessionRoot({ isTablet }: { isTablet: boolean }) {
  const { authReady, authUserId, isGuest } = useUser();
  if (!authReady) return null;
  return (
    <ShopProvider>
      <PuzzleBoardProvider key={authUserId ?? 'signed-out'} userId={authUserId} isGuest={isGuest}>
        <ThemedRoot isTablet={isTablet} />
      </PuzzleBoardProvider>
    </ShopProvider>
  );
}

function ThemedRoot({ isTablet }: { isTablet: boolean }) {
  const { authUserId } = useUser();
  const { theme } = useTheme();
  const styles = GlobalStyle(theme, isTablet);
  const navigation = useNavigation();
  const router = useRouter();
  // On the main tabs the status bar sits on the top bar's panel colour, which can be dark in a light theme.
  const onMainTabs = useSegments()[0] === '(tabs)';
  const lightStatusBar = onMainTabs ? isDarkColor(theme.panel, theme.dark) : theme.dark;

  return (
    <>
      <Stack
        screenOptions={{
          headerBackButtonDisplayMode: 'minimal',
          headerBackButtonMenuEnabled: true,
          headerTintColor: theme.titleText, // Use theme's title text color
          headerStyle: {
            backgroundColor: "transparent",
          },
          headerTitleStyle: {
            color: theme.titleText, // Use theme's title text color
            fontWeight: '700',
            fontSize: isTablet ? 25 : 20,
            fontFamily: "Nunito",
          },
          contentStyle: {
            backgroundColor: theme.background,
          },
          headerTransparent: true,
          headerTitle: ({ ...props }) =>
            <Text style={{
              ...styles.h4, 
              color: theme.primaryText
            }}>
              {props.children}
            </Text>,
          headerBackground: () =>
            <LinearGradient style={{
              ...StyleSheet.absoluteFill
            }} colors={[modeColors(theme).headerFade, 'transparent']} />
        }}
      >
        <Stack.Screen
          name="index"
          options={{
            title: '',
            headerShown: true,
            headerBackVisible: false,
          }}
        />
        <Stack.Screen
          name="auth/sign_up"
          options={() => ({
            title: '',
            animation: 'ios_from_right',
            headerShown: true,
            headerBackVisible: true,
            headerBackButtonDisplayMode: 'minimal'
          })}
        />
        <Stack.Protected guard={authUserId !== null}>
          <Stack.Screen
            name="(tabs)"
            options={({ route }) => {
              // derive active tab from nested tab navigator state
              const focused = getFocusedRouteNameFromRoute(route) ?? 'home';
              // map route names to friendly titles if desired
              const titleMap: Record<string, string> = {
                lessons: 'Lessons',
                puzzles: 'Puzzles',
                home: 'Home',
                classroom: 'Classroom',
                shop: 'Shop',
              };
              return {
                title: titleMap[focused] ?? 'App',
                headerShown: false,
                headerBackVisible: false,
              };
            }}
          />
          {/* Puzzle and lesson screens get the solid app header (DESIGN.md → Header and footer).
              It stays `headerTransparent` so the screens' board layout, which measures the header, holds. */}
          <Stack.Screen
            name="puzzles/demo_puzzle"
            options={() => ({
              title: 'Rated Puzzle',
              animation: 'ios_from_right',
              headerShown: true,
              header: ({ options }) => <ScreenHeader title={options.title} />,
            })}
          />
          <Stack.Screen
            name="lessons/[lesson]"
            options={() => ({
              animation: 'ios_from_right',
              headerShown: true,
              header: ({ options }) => <ScreenHeader title={options.title} />,
            })}
          />
          <Stack.Screen
            name="profile"
            options={() => ({
              title: 'Profile',
              animation: 'ios_from_right',
              headerShown: true,
              // Solid like the other pushed screens. It stays `headerTransparent` (a non-transparent
              // custom header gets the safe area twice); the screen pads its content by the header height.
              header: ({ options }) => <ScreenHeader title={options.title} />,
            })}
          />
        </Stack.Protected>
        <Stack.Screen name="+not-found" />
      </Stack>
      <StatusBar style={lightStatusBar ? 'light' : 'dark'} />
      {authUserId !== null && <ConnectionGate />}
    </>
  );
}
