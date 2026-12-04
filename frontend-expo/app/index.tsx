import React, { useRef } from 'react';
import { Image, StyleSheet, ImageBackground, Text, TouchableOpacity } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { configureReanimatedLogger, ReanimatedLogLevel } from 'react-native-reanimated';
import GlobalStyle from '@/context/GlobalStyle';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { themeBackground } from '@/components/ThemeBackground';
import { Themes } from '@/constants/Themes';
import { AuthButton, AuthCard, AuthTitle } from '@/components/AuthForm';
import { supabase } from '@/api/SupabaseClient';
import { useIsTablet } from '@/hooks/useIsTablet';
import { useUser } from '@/context/UserContext';
import { useConnectionPreflight } from '@/hooks/useConnectionPreflight';
import ConnectionAlert from '@/components/ConnectionAlert';
import { isNetworkError } from '@/utils/network';

// This is the default configuration
configureReanimatedLogger({
  level: ReanimatedLogLevel.warn,
  strict: false, // Reanimated runs in strict mode by default
});

export default function HomeScreen() {
  const router = useRouter(); // Access router object
  const theme = Themes.default;
  const isTablet = useIsTablet();
  const connection = useConnectionPreflight();
  // Signed in from an earlier launch (the session is saved on the device): go straight in. Read
  // once, so signing in from the screens stacked on top of this one doesn't redirect a second time.
  const { authUserId } = useUser();
  const signedInAtLaunch = useRef(authUserId).current;

  const continueAsGuest = async () => {
    const { error } = await supabase.auth.signInAnonymously();
    if (error) {
      if (isNetworkError(error)) connection.showNetworkProblem();
      console.error('[guest login] signInAnonymously failed:', error.message);
      return;
    }
    router.push('/(tabs)/home');
  };

  if (signedInAtLaunch) return <Redirect href="/(tabs)/home" />;

  const styles = GlobalStyle(theme, isTablet);
  const localStyles = StyleSheet.create({
    landingContainer: {
      gap: 20,
      flexDirection: 'column',
      marginBottom: 300,
      alignItems: 'center',
      justifyContent: 'center',
    },

    backgroundImg: {
      height: 1350 / (isTablet ? 1.7 : 3),
      width: 1139 / (isTablet ? 1.7 : 3),
      bottom: 0,
      left: 0,
      position: 'absolute',
      opacity: 0.6,
    },

    continueButton: {
      padding: 10,
      paddingHorizontal: 20,
      width: '100%',
      alignItems: 'flex-end',
    },

    logInSplash: {
      textAlign: 'center',
      color: theme.primaryText,
    },
    buttonText: {
      fontSize: 20,
      fontWeight: 'bold',
      textAlign: 'center',
    }

  });

  return (
    <ImageBackground
      source={themeBackground(theme.name)}
      style={styles.contentContainer}
    >
      <Image source={require('@/assets/images/backgrounds/icon-full.png')} style={localStyles.backgroundImg} />

      <SafeAreaProvider style={localStyles.landingContainer}>
        <TouchableOpacity // Continue without account button
          style={localStyles.continueButton}
          onPress={() => { void connection.run(continueAsGuest); }}
        >
          <Text style={[styles.link, { color: theme.primaryText, textAlign: 'right' }]}>
            Continue without an account
          </Text>
        </TouchableOpacity>

        <AuthCard isTablet={isTablet}>
          <AuthTitle isTablet={isTablet} subtitle="create your account" />
          <AuthButton isTablet={isTablet} title="Sign up with Email" onPress={() => router.push('/auth/sign_up')} />
          <Text style={[styles.h5, { color: theme.primaryText, textAlign: 'center', paddingTop: 10 }]}>Already have an account?</Text>
          <AuthButton isTablet={isTablet} title="Sign in" onPress={() => router.push('/auth/log_in')} />
        </AuthCard>

      </SafeAreaProvider>

      <ConnectionAlert visible={connection.problem !== null} kind={connection.problem ?? 'offline'}
        retrying={connection.retrying} onRetry={connection.retry} onCancel={connection.cancel} />

    </ImageBackground>
  );
}