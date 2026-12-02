import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';
import { PUZZLE_THEMES } from '@/constants/PuzzleThemes';

type Props = {
  color: string;
  title: string;
  puzzleIds: readonly string[];
  pieceThemes: readonly string[];
  completedIds: readonly string[];
  onSelect: (puzzleId: string) => void;
};

// Each closed path owns its tabs and cutouts, so clearing a piece exposes the page behind it.
const PIECE_PATHS = [
  'M0 0H100V30a20 20 0 0 1 0 40V100H70a20 20 0 0 1 -40 0H0Z',
  'M100 0H200V30a20 20 0 0 1 0 40V100H170a20 20 0 0 1 -40 0H100V70a20 20 0 0 0 0 -40Z',
  'M200 0H300V100H270a20 20 0 0 1 -40 0H200V70a20 20 0 0 0 0 -40Z',
  'M0 100H30a20 20 0 0 0 40 0H100V130a20 20 0 0 1 0 40V200H70a20 20 0 0 0 -40 0H0Z',
  'M100 100H130a20 20 0 0 0 40 0H200V130a20 20 0 0 0 0 40V200H170a20 20 0 0 0 -40 0H100V170a20 20 0 0 0 0 -40Z',
  'M200 100H230a20 20 0 0 0 40 0H300V200H270a20 20 0 0 1 -40 0H200V170a20 20 0 0 1 0 -40Z',
  'M0 200H30a20 20 0 0 1 40 0H100V230a20 20 0 0 0 0 40V300H0Z',
  'M100 200H130a20 20 0 0 1 40 0H200V230a20 20 0 0 1 0 40V300H100V270a20 20 0 0 1 0 -40Z',
  'M200 200H230a20 20 0 0 0 40 0H300V300H200V270a20 20 0 0 0 0 -40Z',
];

export default function ThemePuzzleGrid({ color, title, puzzleIds, pieceThemes, completedIds, onSelect }: Props) {
  return (
    <View style={styles.frame}>
      <View style={styles.board}>
        <Svg pointerEvents="none" accessible={false} width="100%" height="100%" viewBox="0 0 300 300">
          <G stroke="#DDDDDD" strokeWidth="1.5">
            {puzzleIds.map((id, index) => {
              const theme = PUZZLE_THEMES.find(theme => theme.key === pieceThemes[index]);
              return <Path key={id} d={PIECE_PATHS[index]} fill={completedIds.includes(id) ? 'none' : theme?.color ?? color} />;
            })}
          </G>
        </Svg>
        <View style={StyleSheet.absoluteFill}>
          {puzzleIds.map((puzzleId, index) => {
            const completed = completedIds.includes(puzzleId);
            return (
              <Pressable key={puzzleId} accessibilityRole="button"
                accessibilityLabel={`${title} puzzle ${index + 1} of 9${completed ? ', completed' : ''}`}
                accessibilityHint={completed ? undefined : 'Open this puzzle'}
                accessibilityState={{ disabled: completed }} disabled={completed}
                onPress={() => onSelect(puzzleId)}
                style={({ pressed }) => [styles.piece, { left: `${(index % 3) * 100 / 3}%`,
                  top: `${Math.floor(index / 3) * 100 / 3}%`, opacity: pressed ? 0.6 : 1 }]}>
                <View style={[styles.badge, completed && styles.completedBadge]}>
                  <Text style={styles.pieceLabel}>{completed ? '✓' : index + 1}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: '88%', maxWidth: 580, aspectRatio: 1, alignSelf: 'center', borderWidth: 12,
    borderRadius: 24, borderColor: '#DDDDDD' },
  board: { flex: 1, borderRadius: 12, overflow: 'hidden' },
  piece: { position: 'absolute', width: '33.333333%', height: '33.333333%', alignItems: 'center', justifyContent: 'center' },
  badge: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#44475F', alignItems: 'center', justifyContent: 'center' },
  completedBadge: { backgroundColor: '#217A45' },
  pieceLabel: { color: '#FFFFFF', fontFamily: 'Nunito', fontWeight: '900', fontSize: 22 },
});
