import React, { useRef, useState } from 'react';
import { Alert, Image, StyleSheet, ImageBackground, Text, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { configureReanimatedLogger, ReanimatedLogLevel } from 'react-native-reanimated';
import GlobalStyle from '@/context/GlobalStyle';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { themeBackground } from '@/components/ThemeBackground';
import { Themes } from '@/constants/Themes';
import { AuthButton, AuthCard, AuthField, AuthTitle } from '@/components/AuthForm';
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

/**
 * The landing page is the sign-in screen. Under the form, players without an account can
 * sign up or carry on as a guest.
 */
export default function SignInScreen() {
  const router = useRouter();
  const theme = Themes.default;
  const isTablet = useIsTablet();
  const connection = useConnectionPreflight();
  const headerHeight = useHeaderHeight();
  // Signed in from an earlier launch (the session is saved on the device): go straight in. Read
  // once, so signing in here or from the screens stacked on top doesn't redirect a second time.
  const { authUserId } = useUser();
  const signedInAtLaunch = useRef(authUserId).current;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const signIn = async () => {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (error) {
      if (isNetworkError(error)) connection.showNetworkProblem();
      else Alert.alert('Error', error.message);
      return;
    }

    if (!data.user) {
      Alert.alert('Error', 'Failed to log in');
      return;
    }

    router.push('/(tabs)/home');
  };

  const handleSignIn = async () => {
    if (!email || !password) {
      Alert.alert('Error', 'Please enter both email and password');
      return;
    }

    setLoading(true);
    try {
      // Checks the server first, so a player is never let into an app that can't load anything.
      await connection.run(signIn);
    } catch (err: unknown) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  };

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
    // The card starts just under the (transparent) header, leaving the knight art below it.
    landingContainer: {
      flex: 1,
      gap: 20,
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'flex-start',
      paddingTop: headerHeight + (isTablet ? 60 : 16),
    },
    backgroundImg: {
      height: 1350 / (isTablet ? 1.7 : 3),
      width: 1139 / (isTablet ? 1.7 : 3),
      bottom: 0,
      left: 0,
      position: 'absolute',
      opacity: 0.6,
    },
    newAccount: { gap: isTablet ? 16 : 12, marginTop: isTablet ? 12 : 8 },
    // The stack's own gap spaces these, not AuthButton's default top margin.
    stackedButton: { marginTop: 0 },
  });

  return (
    <ImageBackground
      source={themeBackground(theme.name)}
      style={styles.contentContainer}
    >
      <Image source={require('@/assets/images/backgrounds/icon-full.png')} style={localStyles.backgroundImg} />

      <SafeAreaProvider style={localStyles.landingContainer}>
        <AuthCard isTablet={isTablet}>
          <AuthTitle isTablet={isTablet} />
          <AuthField isTablet={isTablet} label="Email" placeholder="email address" value={email} onChangeText={setEmail} />
          <AuthField isTablet={isTablet} label="Password" placeholder="password" value={password} onChangeText={setPassword} secureTextEntry />
          <AuthButton isTablet={isTablet} title={loading ? 'Signing in...' : 'Sign in'} onPress={handleSignIn} disabled={loading} />

          <View style={localStyles.newAccount}>
            <Text style={[styles.h5, { color: theme.primaryText, textAlign: 'center' }]}>Create an account</Text>
            <AuthButton isTablet={isTablet} title="Sign up" color={theme.panel} textColor={theme.primaryText}
              style={localStyles.stackedButton} onPress={() => router.push('/auth/sign_up')} />
            <AuthButton isTablet={isTablet} title="Continue as guest" color={theme.panel} textColor={theme.primaryText}
              style={localStyles.stackedButton} onPress={() => { void connection.run(continueAsGuest); }} />
          </View>
        </AuthCard>
      </SafeAreaProvider>

      <ConnectionAlert visible={connection.problem !== null} kind={connection.problem ?? 'offline'}
        retrying={connection.retrying} onRetry={connection.retry} onCancel={connection.cancel} />

    </ImageBackground>
  );
}
