import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { AuthButton } from '@/components/AuthForm';
import { AUTH } from '@/constants/Colors';
import GlobalStyle from '@/context/GlobalStyle';
import { useTheme } from '@/context/ThemeContext';
import { useIsTablet } from '@/hooks/useIsTablet';

/**
 * Stands in for an account-only feature (the shop, classes, leaderboard) while playing as a guest,
 * with a way to create an account. A new account starts fresh: guest progress stays behind.
 */
export default function GuestLocked({ message, compact = false }: {
  /** One line on what an account unlocks here, e.g. "Create an account to earn blitz". */
  message: string;
  /** A smaller version for use inside another card. */
  compact?: boolean;
}) {
  const { theme } = useTheme();
  const isTablet = useIsTablet();
  const router = useRouter();
  const styles = GlobalStyle(theme, isTablet);

  return (
    <View testID="guest-locked" accessibilityRole="summary"
      style={[local.card, { gap: isTablet ? 18 : 12, padding: compact ? 0 : isTablet ? 30 : 20 }]}>
      {!compact && <MaterialCommunityIcons name="account-lock-outline" size={isTablet ? 64 : 48} color={AUTH.title} />}
      <Text style={[styles.h4, { color: theme.primaryText, textAlign: 'center' }]}>{message}</Text>
      <AuthButton isTablet={isTablet} title="Create an account" onPress={() => router.push('/auth/sign_up')} />
    </View>
  );
}

const local = StyleSheet.create({
  card: { alignItems: 'center', justifyContent: 'center' },
});
