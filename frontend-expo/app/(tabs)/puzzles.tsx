import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { getMyRatings, ThemeRatings } from '@/api/Ratings';
import ThemeRatingsList from '@/components/puzzles/ThemeRatingsList';
import RewardWheel, { PRACTICE_PRIZES } from '@/components/puzzles/RewardWheel';
import ThemePuzzleGrid from '@/components/puzzles/ThemePuzzleGrid';
import PageHeading from '@/components/PageHeading';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { usePuzzleBoard } from '@/context/PuzzleBoardContext';
import { useShop } from '@/context/ShopContext';
import { BOARD_REWARD } from '@/api/BoardReward';
import { BLITZ_COLOR } from '@/constants/Blitz';
import { useUnlockedThemes } from '@/hooks/useUnlockedThemes';
import { darken, PUZZLE_THEMES, RATED_BOARD_COLOR } from '@/constants/PuzzleThemes';
import { useTheme } from '@/context/ThemeContext';
import { BackgroundContext } from '@/context/Backgrounds';
import GlobalStyle from '@/context/GlobalStyle';
import { useIsTablet } from '@/hooks/useIsTablet';
import { isCompletionPending, waitForPendingCompletion } from '@/utils/pendingCompletion';

export { RATED_BOARD_COLOR };

// Copy is a first pass; the wording is still being worked out.
export const RATED_PUZZLES_TITLE = 'Rated Puzzles';
export const RATED_PUZZLES_SUBTITLE = 'These count! Each one you solve changes your rating.';

export default function PuzzlesScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const isTablet = useIsTablet();
  const styles = GlobalStyle(theme, isTablet);
  const unlockedThemes = useUnlockedThemes();
  const puzzleBoard = usePuzzleBoard();
  const board = puzzleBoard?.board ?? null;
  const ensure = puzzleBoard?.ensure;

  useEffect(() => { ensure?.(); }, [ensure]);

  const { loadShop } = useShop();
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const claimReward = async () => {
    if (claiming || !puzzleBoard) return;
    setClaiming(true);
    setClaimError(null);
    try {
      await puzzleBoard.claim();
      void loadShop();
    } catch {
      setClaimError("Couldn't claim your blitz. Try again!");
    } finally {
      setClaiming(false);
    }
  };

  const [previewSpin, setPreviewSpin] = useState(0);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const prize = board?.prize;
  const showPreview = __DEV__ && previewSpin > 0 && !prize;
  const showWheel = !!prize || showPreview;
  useEffect(() => {
    if (prize) {
      setPreviewSpin(0);
      void loadShop();
    }
  }, [prize, loadShop]);
  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [showWheel]);
  const focusedTheme = board?.themes.length === 1
    ? PUZZLE_THEMES.find(tactic => tactic.key === board.themes[0]) : undefined;

  const [ratings, setRatings] = useState<ThemeRatings | null>(null);
  const [ratingsUpdating, setRatingsUpdating] = useState(false);

  // Refetch whenever the tab comes back into focus, so ratings update after solving a puzzle.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      // A just-solved puzzle may still be saving: show spinners, not the old ratings, until it's in.
      if (isCompletionPending()) setRatingsUpdating(true);
      waitForPendingCompletion()
        .then(() => (active ? getMyRatings() : null))
        .then((data) => { if (active && data) setRatings(data); })
        .catch((error) => console.log('Error loading theme ratings:', error))
        .finally(() => { if (active) setRatingsUpdating(false); });
      return () => { active = false; };
    }, [])
  );

  const solved = board?.status === 'ready' ? board.completedIds.length : 0;
  const buttonStyle = [localStyles.actionButton, {
    backgroundColor: RATED_BOARD_COLOR,
    borderBottomColor: darken(RATED_BOARD_COLOR, 0.22),
    minHeight: isTablet ? 68 : 58,
  }];

  return (
    <GestureHandlerRootView style={{ ...styles.contentContainer }}>
      <BackgroundContext theme={theme}>
        <ScrollView ref={scroll} contentContainerStyle={{
          paddingTop: isTablet ? 40 : 24,
          paddingHorizontal: isTablet ? 36 : 20,
          paddingBottom: insets.bottom + 40,
        }}>
          <View style={localStyles.content}>
            {showWheel ? (
              <>
                {prize && board && puzzleBoard ? (
                  <RewardWheel key={board.id} prize={prize} focusRequired={board.focusRequired}
                    onContinue={puzzleBoard.advance} />
                ) : (
                  <RewardWheel key={previewSpin} preview prize={PRACTICE_PRIZES[(previewSpin - 1) % PRACTICE_PRIZES.length]}
                    onContinue={async () => setPreviewSpin(spin => spin + 1)} />
                )}
                {showPreview && (
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back to puzzles"
                    onPress={() => setPreviewSpin(0)} style={localStyles.previewLink}>
                    <Text style={[localStyles.linkText, { color: theme.primaryText }]}>Back to puzzles</Text>
                  </TouchableOpacity>
                )}
              </>
            ) : <>
              <PageHeading tab="puzzles" title={RATED_PUZZLES_TITLE} subtitle={RATED_PUZZLES_SUBTITLE} />

              <View style={{ marginTop: isTablet ? 32 : 24 }}>
                {board?.status === 'ready' ? (
                  <>
                    {focusedTheme && <Text style={[localStyles.boardLabel, { color: theme.primaryText }]}>
                      {focusedTheme.title} board
                    </Text>}
                    {!!board.boostsRemaining && <Text style={[localStyles.boardLabel, { color: theme.primaryText }]}>
                      2× boost active · Next positive rating gain
                    </Text>}
                    <ThemePuzzleGrid color={RATED_BOARD_COLOR} title={focusedTheme?.title ?? "Rated"} puzzleIds={board.puzzleIds}
                      pieceThemes={board.pieceThemes} completedIds={board.completedIds}
                      onSelect={puzzleId => router.push({ pathname: '/puzzles/demo_puzzle',
                        params: { puzzle: puzzleId, boardSession: board.id } })} />
                    <Text accessibilityLiveRegion="polite" style={[localStyles.progress, {
                      color: theme.primaryText, fontSize: isTablet ? 24 : 20,
                    }]}>
                      {solved} of 9 solved
                    </Text>
                    {solved === 9 && board.useDraw && (
                      <Text accessibilityLiveRegion="polite" style={[localStyles.statusText, { color: theme.primaryText }]}>
                        Saving your final solve…
                      </Text>
                    )}
                    {solved === 9 && !board.useDraw && !board.claimed && (
                      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Claim ${BOARD_REWARD} blitz`}
                        accessibilityState={{ disabled: claiming, busy: claiming }} disabled={claiming}
                        onPress={claimReward} style={[buttonStyle, localStyles.claimButton]}>
                        {claiming ? <ActivityIndicator testID="claim-spinner" color="#FFFFFF" /> : (
                          <>
                            <MaterialCommunityIcons name="lightning-bolt" size={isTablet ? 32 : 28} color={BLITZ_COLOR} />
                            <Text style={[localStyles.buttonText, { fontSize: isTablet ? 24 : 20 }]}>
                              Claim {BOARD_REWARD}
                            </Text>
                          </>
                        )}
                      </TouchableOpacity>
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
                    <TouchableOpacity accessibilityRole="button" accessibilityLabel="Retry loading puzzles"
                      onPress={() => puzzleBoard?.retry()} style={buttonStyle}>
                      <Text style={[localStyles.buttonText, { fontSize: isTablet ? 24 : 20 }]}>Try again</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View style={localStyles.status}>
                    <ActivityIndicator size="large" color={RATED_BOARD_COLOR} />
                    <Text style={[localStyles.statusText, { color: theme.primaryText }]}>Loading your puzzles…</Text>
                  </View>
                )}
              </View>

              {__DEV__ && (
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Preview reward wheel"
                  onPress={() => setPreviewSpin(1)} style={localStyles.previewLink}>
                  <Text style={[localStyles.linkText, { color: theme.primaryText }]}>Preview reward wheel</Text>
                </TouchableOpacity>
              )}
              <Text style={[styles.subtitle, localStyles.ratingsHeading, { marginTop: isTablet ? 56 : 40,
                marginBottom: isTablet ? 24 : 18 }]}>
                Puzzle Ratings
              </Text>
              <ThemeRatingsList ratings={ratings} isTablet={isTablet} unlockedThemes={unlockedThemes}
                updating={ratingsUpdating} />
            </>}
          </View>
        </ScrollView>
      </BackgroundContext>
    </GestureHandlerRootView>
  );
}

const localStyles = StyleSheet.create({
  content: { width: '100%', maxWidth: 760, alignSelf: 'center' },
  progress: { fontFamily: 'Nunito', fontWeight: '900', textAlign: 'center', marginTop: 18 },
  status: { minHeight: 280, justifyContent: 'center' },
  statusText: { fontFamily: 'Nunito', fontSize: 17, fontWeight: '700', textAlign: 'center', marginTop: 12 },
  actionButton: { borderRadius: 24, borderBottomWidth: 6, padding: 14, marginTop: 18,
    alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontFamily: 'Nunito', fontWeight: '900', color: '#FFFFFF' },
  boardLabel: { fontFamily: 'Nunito', fontWeight: '800', textAlign: 'center', fontSize: 17, marginBottom: 10 },
  previewLink: { alignSelf: 'center', padding: 12, marginTop: 8 },
  linkText: { fontFamily: 'Nunito', fontWeight: '800', fontSize: 15, textDecorationLine: 'underline' },
  claimButton: { flexDirection: 'row', gap: 8 },
  ratingsHeading: { textAlign: 'center', width: '100%' },
});
