import { useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import HomeIcon from './home/HomeIcon';
import Avatar from '@/components/Avatar';
import { useShop } from '@/context/ShopContext';
import { BLITZ_COLOR } from '@/constants/Blitz';
import { useTheme } from '@/context/ThemeContext';
import { useUser } from '@/context/UserContext';
import { useIsTablet } from '@/hooks/useIsTablet';
import { modeColors } from '@/constants/Colors';
import { layout } from '@/constants/Layout';


/** Rounds the stored rating for display; anything non-numeric (e.g. while loading) shows a dash. */
export function formatElo(rating: unknown): string {
  const value = typeof rating === 'number' ? rating : Number(rating);
  return rating !== '' && rating != null && Number.isFinite(value) ? String(Math.round(value)) : '—';
}

/** The first word of a name: "Alex Parker" → "Alex". */
export function firstName(name: string | null | undefined): string {
  return (name ?? '').trim().split(/\s+/)[0] ?? '';
}

/**
 * The header across the main tabs: the player's photo and first name at left and live blitz/Elo
 * at right. There's no page title: the tab bar already shows which page this is.
 */
export default function TopBar({ updating = false }: {
  /** A just-solved puzzle is still saving: show spinners instead of blitz and elo that are about to change. */
  updating?: boolean;
} = {}) {
  const { theme } = useTheme();
  const { currency } = useShop();
  const { userData, isGuest } = useUser();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const isTablet = useIsTablet();

  // Their real first name where there is one; a nickname or "Guest" otherwise.
  const displayName = firstName(userData.name) || firstName(userData.leaderboardName) || 'Guest';
  const header = layout(isTablet).header;
  const { fontSize, iconSize } = header;
  const textStyle = [styles.text, { color: theme.primaryText, fontSize }];
  // Roughly a 4-digit number at this size, so the bar doesn't shift when the values come back.
  const valueWidth = Math.round(fontSize * 2.4);

  return (
    <View testID="top-bar" style={[styles.bar, {
      paddingTop: insets.top + header.paddingTop,
      paddingBottom: header.paddingBottom,
      backgroundColor: theme.panel,
      gap: 12,
      paddingHorizontal: header.paddingHorizontal,
      borderBottomColor: modeColors(theme).hairline,
    }]}>
      <Pressable testID="top-bar-profile" accessibilityRole="button" accessibilityLabel="Open profile"
        onPress={() => router.navigate('/profile')}
        style={({ pressed }) => [styles.profile, pressed && { opacity: 0.6 }]}>
        <Avatar name={displayName} uri={userData.avatarUrl} size={header.avatar} />
        <Text style={[textStyle, styles.name]} numberOfLines={1}>{displayName}</Text>
      </Pressable>
      <View style={styles.stats}>
        {/* Guests can't earn blitz, so there is no balance to show. */}
        {!isGuest && (
          <View style={styles.stat} accessible
            accessibilityLabel={updating ? 'Blitz updating' : `${currency} blitz`}>
            <HomeIcon name="bolt" size={iconSize} color={BLITZ_COLOR} />
            {updating ? <Spinner testID="top-bar-blitz-updating" color={BLITZ_COLOR} width={valueWidth} />
              : <Text style={textStyle}>{currency}</Text>}
          </View>
        )}
        <View style={styles.stat} accessible
          accessibilityLabel={updating ? 'Elo updating' : `Elo ${formatElo(userData.overallRating)}`}>
          <HomeIcon name="knight" size={iconSize} color={theme.primaryText} />
          {updating ? <Spinner testID="top-bar-elo-updating" color={theme.primaryText} width={valueWidth} />
            : <Text style={textStyle}>{formatElo(userData.overallRating)}</Text>}
        </View>
      </View>
    </View>
  );
}

function Spinner({ testID, color, width }: { testID: string; color: string; width: number }) {
  return (
    <View testID={testID} style={[styles.spinner, { minWidth: width }]}>
      <ActivityIndicator size="small" color={color} />
    </View>
  );
}

const styles = StyleSheet.create({
  spinner: { alignItems: 'flex-start', justifyContent: 'center' },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    zIndex: 1,
  },
  stats: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  text: { fontFamily: 'Nunito', fontWeight: '800' },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0, minHeight: 48 },
  name: { flexShrink: 1 },
});
