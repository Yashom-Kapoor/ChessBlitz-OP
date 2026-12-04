import React, { useEffect, useId, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import Svg, { ClipPath, Defs, G, Path, Rect } from 'react-native-svg';
import { PUZZLE_BOARD } from '@/constants/PuzzleThemes';
import { layout } from '@/constants/Layout';
import { useIsTablet } from '@/hooks/useIsTablet';

type Props = {
  /** The two piece colours, alternating like a checkerboard. */
  colors: readonly [string, string];
  title: string;
  puzzleIds: readonly string[];
  completedIds: readonly string[];
  onSelect: (puzzleId: string) => void;
  /** Whether a newly solved piece may pop now. Off while the tab is hidden, so the pop is seen on return. */
  animate?: boolean;
};


/**
 * Which of two neighbouring cells owns the tab on the edge between them (the other gets the
 * socket). Keys are "lower-higher" cell indices; cells run left to right, top to bottom.
 */
const TAB_OWNER: Record<string, number> = {
  '0-1': 0, '1-2': 1, '3-4': 3, '4-5': 5, '6-7': 7, '7-8': 7,
  '0-3': 0, '1-4': 1, '2-5': 2, '3-6': 6, '4-7': 7, '5-8': 5,
};

const CELL = 100;
const TAB = 20;

/** One jigsaw piece's outline in the board's 300×300 space, traced clockwise. */
function piecePath(index: number): string {
  const col = index % 3;
  const row = Math.floor(index / 3);
  const [x0, y0, x1, y1] = [col * CELL, row * CELL, (col + 1) * CELL, (row + 1) * CELL];
  const side = (fx: number, fy: number, tx: number, ty: number, neighbour: number | null) => {
    if (neighbour === null) return `L${tx} ${ty}`;
    const [ux, uy] = [(tx - fx) / CELL, (ty - fy) / CELL];
    const [mx, my] = [(fx + tx) / 2, (fy + ty) / 2];
    const key = `${Math.min(index, neighbour)}-${Math.max(index, neighbour)}`;
    // Walking clockwise, sweep 1 bulges out (a tab) and sweep 0 cuts in (a socket).
    const sweep = TAB_OWNER[key] === index ? 1 : 0;
    return `L${mx - TAB * ux} ${my - TAB * uy}A${TAB} ${TAB} 0 0 ${sweep} ${mx + TAB * ux} ${my + TAB * uy}L${tx} ${ty}`;
  };
  return `M${x0} ${y0}`
    + side(x0, y0, x1, y0, row > 0 ? index - 3 : null)
    + side(x1, y0, x1, y1, col < 2 ? index + 1 : null)
    + side(x1, y1, x0, y1, row < 2 ? index + 3 : null)
    + side(x0, y1, x0, y0, col > 0 ? index - 1 : null)
    + 'Z';
}

const PATHS = Array.from({ length: 9 }, (_, index) => piecePath(index));

/**
 * The Rated Puzzles board: nine jigsaw pieces in a two-tone checkerboard, one per puzzle. Solving a puzzle pops its
 * piece off the board, so the recessed well behind it shows through.
 */
export default function ThemePuzzleGrid({ colors, title, puzzleIds, completedIds, onSelect, animate = true }: Props) {
  const isTablet = useIsTablet();
  const clipId = `puzzle-${useId().replace(/:/g, '')}`;

  const solved = puzzleIds.map(id => completedIds.includes(id));
  // 0 = on the board, 1 = popped off. Pieces already solved when the board appears start gone.
  const progress = useRef(solved.map(done => new Animated.Value(done ? 1 : 0))).current;
  const wasSolved = useRef(solved);
  const reduceMotion = useRef(false);
  const [pressedIndex, setPressedIndex] = useState<number | null>(null);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(value => { reduceMotion.current = value; }).catch(() => {});
  }, []);

  const solvedKey = solved.join(',');
  useEffect(() => {
    // Hidden: leave newly solved pieces on the board until the tab is back in view.
    if (!animate) {
      solved.forEach((done, index) => { if (!done) progress[index]?.setValue(0); });
      wasSolved.current = wasSolved.current.map((was, index) => was && Boolean(solved[index]));
      return;
    }
    solved.forEach((done, index) => {
      const value = progress[index];
      if (!value) return;
      if (!done) value.setValue(0);
      else if (!wasSolved.current[index]) {
        if (reduceMotion.current) value.setValue(1);
        else Animated.timing(value, { toValue: 1, duration: 260, easing: Easing.inOut(Easing.quad), useNativeDriver: true }).start();
      }
    });
    wasSolved.current = solved;
    // `solvedKey` captures `solved`; the rest are refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [solvedKey, animate]);

  return (
    <View style={[styles.frame, { maxWidth: layout(isTablet).page.boardMaxWidth, maxHeight: layout(isTablet).page.boardMaxWidth }]}>
      <View style={styles.board}>
        {PATHS.map((path, index) => {
          const t = progress[index];
          if (!t) return null;
          const col = index % 3;
          const row = Math.floor(index / 3);
          const fill = colors[(row + col) % 2];
          return (
            <Animated.View key={index} pointerEvents="none" style={[StyleSheet.absoluteFill, {
              opacity: t.interpolate({ inputRange: [0, 0.35, 1], outputRange: [pressedIndex === index ? 0.6 : 1, 1, 0] }),
              // Pop: a quick swell, then shrink to nothing about the piece's own centre.
              transform: [{ scale: t.interpolate({ inputRange: [0, 0.35, 1], outputRange: [1, 1.08, 0] }) }],
              transformOrigin: `${((col + 0.5) * 100) / 3}% ${((row + 0.5) * 100) / 3}%`,
            }]}>
              <Svg accessible={false} width="100%" height="100%" viewBox="0 0 300 300">
                <Defs><ClipPath id={`${clipId}-${index}`}><Rect width="300" height="300" rx="18" /></ClipPath></Defs>
                <G clipPath={`url(#${clipId}-${index})`}>
                  {/* A hairline in the piece's own colour hides anti-aliasing seams between pieces. */}
                  <Path d={path} fill={fill} stroke={fill} strokeWidth={0.8} />
                </G>
              </Svg>
            </Animated.View>
          );
        })}
        <View style={StyleSheet.absoluteFill}>
          {puzzleIds.map((puzzleId, index) => {
            const completed = solved[index];
            return (
              <Pressable key={puzzleId} accessibilityRole="button"
                accessibilityLabel={`${title} puzzle ${index + 1} of 9${completed ? ', completed' : ''}`}
                accessibilityHint={completed ? undefined : 'Open this puzzle'}
                accessibilityState={{ disabled: completed }} disabled={completed}
                onPress={() => onSelect(puzzleId)}
                onPressIn={() => setPressedIndex(index)}
                onPressOut={() => setPressedIndex(null)}
                style={[styles.piece, { left: `${(index % 3) * 100 / 3}%`, top: `${Math.floor(index / 3) * 100 / 3}%` }]} />
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: '88%', aspectRatio: 1, alignSelf: 'center', padding: 12,
    borderRadius: 24, backgroundColor: PUZZLE_BOARD.frame },
  board: { flex: 1, borderRadius: 18, overflow: 'hidden', backgroundColor: PUZZLE_BOARD.well },
  piece: { position: 'absolute', width: '33.333333%', height: '33.333333%' },
});
