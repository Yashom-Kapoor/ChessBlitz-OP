import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import FontAwesome6 from '@expo/vector-icons/FontAwesome6';
import { ratingFor, ThemeRatings } from '@/api/Ratings';
import { COMING_SOON_COLOR, desaturate, PUZZLE_THEMES, PUZZLE_THEME_TEXT_COLOR } from '@/constants/PuzzleThemes';
import { WHITE } from '@/constants/Colors';
import ChunkyButton from '@/components/ui/ChunkyButton';

type Props = {
  ratings: ThemeRatings | null;
  isTablet: boolean;
  /** Theme keys the player has unlocked. Locked themes keep a washed-out tint of their color. */
  unlockedThemes: readonly string[];
  /** A just-solved puzzle is still saving: show spinners instead of ratings that are about to change. */
  updating?: boolean;
};

/** How far a locked row's color moves toward gray: soft, but each theme keeps its own tint. */
export const LOCKED_DESATURATION = 0.6;

/**
 * Rows are chunky buttons because each will open its theme's page. That page isn't built yet, so
 * a press does nothing for now: wire it up here once it exists.
 */
export const openThemePage = (_themeKey: string) => {};

export default function ThemeRatingsList({ ratings, isTablet, unlockedThemes, updating = false }: Props) {
  const titleStyle = { fontSize: isTablet ? 32 : 26, lineHeight: isTablet ? 40 : 32 };
  const pillStyle = {
    paddingHorizontal: isTablet ? 18 : 14,
    paddingVertical: isTablet ? 10 : 8,
    borderRadius: isTablet ? 24 : 20,
    gap: isTablet ? 10 : 8,
  };
  const iconSize = isTablet ? 26 : 21;

  return (
    <View style={[styles.list, { gap: isTablet ? 26 : 18 }]}>
      {PUZZLE_THEMES.map(puzzle => {
        const locked = !unlockedThemes.includes(puzzle.key);
        const rating = ratingFor(ratings, puzzle.key);
        const color = locked ? desaturate(puzzle.color, LOCKED_DESATURATION) : puzzle.color;
        return (
          <ChunkyButton key={puzzle.key} size="lg" align="left" color={color} testID={`theme-rating-${puzzle.key}`}
            onPress={() => openThemePage(puzzle.key)}
            accessibilityLabel={locked ? `${puzzle.title}, locked`
              : updating ? `${puzzle.title}, rating updating`
              : `${puzzle.title}, ${rating === null ? 'rating unavailable' : `rating ${rating}`}`}>
            <View style={styles.row}>
            <Text style={[styles.title, titleStyle, { color: PUZZLE_THEME_TEXT_COLOR }]}>{puzzle.title}</Text>
            {locked ? (
              <FontAwesome6 name="lock" iconStyle="solid" size={iconSize + 4} color={PUZZLE_THEME_TEXT_COLOR} />
            ) : (
              <View style={[styles.pill, pillStyle]}>
                <FontAwesome6 name="chess-knight" iconStyle="solid" size={iconSize} color={puzzle.color} />
                {updating ? (
                  // Same width as a 4-digit rating so the pill doesn't jump when the number comes back.
                  <View testID={`theme-rating-${puzzle.key}-updating`}
                    style={[styles.spinnerSlot, { minWidth: isTablet ? 60 : 48 }]}>
                    <ActivityIndicator size="small" color={puzzle.color} />
                  </View>
                ) : (
                  <Text style={[styles.ratingText, { color: puzzle.color, fontSize: isTablet ? 26 : 21 }]}>{rating ?? '—'}</Text>
                )}
              </View>
            )}
            </View>
          </ChunkyButton>
        );
      })}
      <ChunkyButton size="lg" align="left" color={COMING_SOON_COLOR} accessibilityLabel="Coming Soon, locked"
        onPress={() => openThemePage('coming-soon')} style={styles.comingSoon}>
        <View style={styles.row}>
          <Text style={[styles.title, titleStyle, { color: PUZZLE_THEME_TEXT_COLOR }]}>Coming Soon</Text>
          <FontAwesome6 name="lock" iconStyle="solid" size={iconSize + 4} color={PUZZLE_THEME_TEXT_COLOR} />
        </View>
      </ChunkyButton>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { width: '100%' },
  row: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 16 },
  title: { flex: 1, fontFamily: 'Nunito', fontWeight: '900' },
  pill: { flexDirection: 'row', alignItems: 'center', flexShrink: 0, backgroundColor: WHITE },
  ratingText: { fontFamily: 'Nunito', fontWeight: '900', fontVariant: ['tabular-nums'] },
  comingSoon: { opacity: 0.75 },
  spinnerSlot: { alignItems: 'center', justifyContent: 'center' },
});
