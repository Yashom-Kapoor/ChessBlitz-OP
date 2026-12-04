import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import ChunkyButton from '@/components/ui/ChunkyButton';
import { useFocusEffect, useRouter } from 'expo-router';
import { getMyRatings, ThemeRatings } from '@/api/Ratings';
import ThemeRatingsList from '@/components/puzzles/ThemeRatingsList';
import ThemePuzzleGrid from '@/components/puzzles/ThemePuzzleGrid';
import TabPage from '@/components/TabPage';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { usePuzzleBoard } from '@/context/PuzzleBoardContext';
import { useShop } from '@/context/ShopContext';
import { useUser } from '@/context/UserContext';
import { readGuestProgress } from '@/utils/guestProgress';
import { BOARD_REWARD } from '@/api/BoardReward';
import { BLITZ_COLOR } from '@/constants/Blitz';
import { useUnlockedThemes } from '@/hooks/useUnlockedThemes';
import { useTheme } from '@/context/ThemeContext';
import GlobalStyle from '@/context/GlobalStyle';
import { useIsTablet } from '@/hooks/useIsTablet';
import { RATED_BOARD_COLOR, RATED_BOARD_PIECES } from '@/constants/Colors';
import { isCompletionPending, onCompletionSaved, waitForPendingCompletion } from '@/utils/pendingCompletion';


// Copy is a first pass; the wording is still being worked out. The title is in the header (`tabs.ts`).

export default function PuzzlesScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const isTablet = useIsTablet();
  const styles = GlobalStyle(theme, isTablet);
  const unlockedThemes = useUnlockedThemes();
  const puzzleBoard = usePuzzleBoard();
  const board = puzzleBoard?.board ?? null;
  const ensure = puzzleBoard?.ensure;

  useEffect(() => { ensure?.(); }, [ensure]);

  const { loadShop } = useShop();
  const { authUserId, isGuest } = useUser();
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const claimReward = async () => {
    if (claiming || !puzzleBoard) return;
    setClaiming(true);
    setClaimError(null);
    try {
      await puzzleBoard.claim();
      if (!isGuest) void loadShop();
    } catch {
      setClaimError("Couldn't claim your blitz. Try again!");
    } finally {
      setClaiming(false);
    }
  };

  const [ratings, setRatings] = useState<ThemeRatings | null>(null);
  const [ratingsUpdating, setRatingsUpdating] = useState(false);

  // A save returns the themes it changed: show those at once rather than after a reload.
  useEffect(() => onCompletionSaved(({ themeRatings }) => {
    if (Object.keys(themeRatings).length) setRatings(previous => ({ ...previous, ...themeRatings }));
  }), []);

  // Refetch whenever the tab comes back into focus, so ratings stay in step with the server.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      // A just-solved puzzle may still be saving: show spinners, not the old ratings, until it's in.
      // The save itself delivers the new ratings, so the spinners stop as soon as it finishes
      // and the reload after it runs in the background.
      if (isCompletionPending()) setRatingsUpdating(true);
      waitForPendingCompletion()
        .then(() => {
          if (!active) return null;
          setRatingsUpdating(false);
          // A guest's ratings are kept on this device, not on the server.
          if (isGuest) return authUserId ? readGuestProgress(authUserId).then(progress => progress.themeRatings) : null;
          return getMyRatings();
        })
        .then((data) => { if (active && data) setRatings(data); })
        .catch((error) => console.log('Error loading theme ratings:', error))
        .finally(() => { if (active) setRatingsUpdating(false); });
      return () => { active = false; };
    }, [authUserId, isGuest])
  );

  const solved = board?.status === 'ready' ? board.completedIds.length : 0;

  // A puzzle is marked solved while its screen is still open, so the board waits until this tab is
  // back in view before popping the piece off.
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));

  return (
    <TabPage tab="puzzles">
      <View>
        {board?.status === 'ready' ? (
          <>
            <ThemePuzzleGrid colors={RATED_BOARD_PIECES} title="Rated" puzzleIds={board.puzzleIds}
              completedIds={board.completedIds} animate={focused}
              onSelect={puzzleId => router.push({ pathname: '/puzzles/demo_puzzle',
                params: { puzzle: puzzleId, boardSession: board.id } })} />
            <Text accessibilityLiveRegion="polite" accessibilityLabel={`${solved} of 9 solved`} style={[localStyles.progress, {
              color: theme.primaryText, fontSize: isTablet ? 24 : 20,
            }]}>
              {solved} / 9
            </Text>
            {solved === 9 && !board.claimed && (
              // Guests earn no blitz: a finished board just moves on to the next one.
              <ChunkyButton color={RATED_BOARD_COLOR} onPress={claimReward} style={localStyles.action}
                accessibilityLabel={isGuest ? 'Next board' : `Claim ${BOARD_REWARD} blitz`}
                loading={claiming} testID="claim"
                title={isGuest ? 'Next board' : `Claim ${BOARD_REWARD}`}
                icon={isGuest ? undefined : <MaterialCommunityIcons name="lightning-bolt" size={isTablet ? 32 : 28} color={BLITZ_COLOR} />} />
            )}
            {claimError && (
              <Text accessibilityRole="alert" style={[localStyles.statusText, { color: theme.primaryText }]}>
                {claimError}
              </Text>
            )}
          </>
        ) : board?.status === 'error' ? (
          <View style={localStyles.status}>
            <Text accessibilityRole="alert" style={[localStyles.statusText, { color: theme.primaryText }]}>
              {board.error}
            </Text>
            <ChunkyButton color={RATED_BOARD_COLOR} title="Try again" accessibilityLabel="Retry loading puzzles"
              onPress={() => puzzleBoard?.retry()} style={localStyles.action} />
          </View>
        ) : (
          <View style={localStyles.status}>
            <ActivityIndicator size="large" color={RATED_BOARD_COLOR} />
            <Text style={[localStyles.statusText, { color: theme.primaryText }]}>Loading your puzzles…</Text>
          </View>
        )}
      </View>

      <Text style={[styles.subtitle, localStyles.ratingsHeading, { marginTop: isTablet ? 56 : 40,
        marginBottom: isTablet ? 24 : 18 }]}>
        Puzzle Ratings
      </Text>
      <ThemeRatingsList ratings={ratings} isTablet={isTablet} unlockedThemes={unlockedThemes}
        updating={ratingsUpdating} />
    </TabPage>
  );
}

const localStyles = StyleSheet.create({
  progress: { fontFamily: 'Nunito', fontWeight: '900', textAlign: 'center', marginTop: 18 },
  status: { minHeight: 280, justifyContent: 'center' },
  statusText: { fontFamily: 'Nunito', fontSize: 17, fontWeight: '700', textAlign: 'center', marginTop: 12 },
  action: { marginTop: 18 },
  ratingsHeading: { textAlign: 'center', width: '100%' },
});
