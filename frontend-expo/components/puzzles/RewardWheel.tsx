import React, { useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import Svg, { G, Path, Polygon, Text as SvgText } from 'react-native-svg';
import FontAwesome6 from '@expo/vector-icons/FontAwesome6';
import { useTheme } from '@/context/ThemeContext';
import ChunkyButton from '@/components/ui/ChunkyButton';
import { MEDAL, WHEEL_HUB, WHEEL_INK, WHEEL_SLICES, WHITE } from '@/constants/Colors';
import { useIsTablet } from '@/hooks/useIsTablet';
import type { BoardPrize } from '@/api/BoardReward';
import { PUZZLE_THEMES } from '@/constants/PuzzleThemes';

type Props = {
  prize: BoardPrize;
  focusRequired?: boolean;
  preview?: boolean;
  onContinue: (theme?: string) => Promise<void>;
};

export const PRACTICE_PRIZES: readonly BoardPrize[] = [
  { kind: 'rating_boost' }, { kind: 'blitz', amount: 500 },
  { kind: 'board_theme', theme: 'space_board' }, { kind: 'theme_focus' },
];

const SLICE_LABELS = ['Blitz', '2× Boost', 'Theme', 'Board', 'Blitz', '2× Boost', 'Theme', 'Board'] as const;
const SLICE = 360 / SLICE_LABELS.length;
const LABEL_RADIUS = 74;
/** Which wedge sits under the pointer for each prize the server can award. */
const LANDING: Record<BoardPrize['kind'], number> = {
  blitz: 0, rating_boost: 1, theme_focus: 2, board_theme: 3,
};

const SIZE = 200;
const CENTER = SIZE / 2;
const RADIUS = 96;

function prizeCopy(prize: BoardPrize) {
  switch (prize.kind) {
    case 'blitz': return [`${prize.amount.toLocaleString()} Blitz`, 'Added to your balance.'];
    case 'rating_boost': return ['2× Rating Boost', 'Your next positive rating gain is doubled.'];
    case 'theme_focus': return ['Theme Focus', 'Choose a tactic for your next nine puzzles.'];
    case 'board_theme': {
      const name = prize.theme === 'space_board' ? 'Space' : 'Pixel';
      return [`${name} board unlocked`, 'Your new board theme is ready in the shop.'];
    }
  }
}

function point(radius: number, degrees: number) {
  const rad = (degrees * Math.PI) / 180;
  return [CENTER + radius * Math.cos(rad), CENTER + radius * Math.sin(rad)];
}

/** One wedge, centered so slice 0 sits under the top pointer before the wheel turns. */
function wedgePath(index: number) {
  const start = -90 - SLICE / 2 + index * SLICE;
  const end = start + SLICE;
  const [x0, y0] = point(RADIUS, start);
  const [x1, y1] = point(RADIUS, end);
  return `M ${CENTER} ${CENTER} L ${x0} ${y0} A ${RADIUS} ${RADIUS} 0 0 1 ${x1} ${y1} Z`;
}

/** Rotation that keeps every label upright, including the left side, which would otherwise read upward. */
function labelRotation(index: number) {
  const mid = -90 + index * SLICE;
  let angle = mid + 90;
  const wrapped = ((angle + 180) % 360 + 360) % 360 - 180;
  if (wrapped > 90 || wrapped <= -90) angle += 180;
  return angle;
}

function SliceLabel({ index, ink }: { index: number; ink: boolean }) {
  const label = SLICE_LABELS[index];
  const mid = -90 + index * SLICE;
  const [x, y] = point(LABEL_RADIUS, mid);
  const size = label.length > 6 ? 10 : 14;
  return (
    <G transform={`rotate(${labelRotation(index)} ${x} ${y})`}>
      <SvgText x={x} y={y + size * 0.35} fill={ink ? WHEEL_INK : WHITE} fontFamily="Nunito" fontWeight="900"
        fontSize={size} textAnchor="middle">
        {label}
      </SvgText>
    </G>
  );
}

const confettiColors = WHEEL_SLICES.map(slice => slice.color);
const confetti = Array.from({ length: 16 }, (_, i) => {
  const side = i % 2 === 0 ? -1 : 1;
  const index = Math.floor(i / 2);
  return { side, travel: side * (index * 13 - 50), rise: 32 + (index * 17) % 56,
    spin: side * (80 + index * 25), color: confettiColors[(index + i % 2) % confettiColors.length] };
});

function LandingConfetti({ progress }: { progress: Animated.Value }) {
  const opacity = progress.interpolate({ inputRange: [0, 0.08, 0.65, 1], outputRange: [0, 1, 1, 0] });
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" aria-hidden testID="landing-confetti">
      {confetti.map((piece, i) => (
        <Animated.View key={i} style={[s.confetti, {
          left: piece.side < 0 ? '24%' : '76%', backgroundColor: piece.color, opacity,
          transform: [
            { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, piece.travel] }) },
            { translateY: progress.interpolate({ inputRange: [0, 0.38, 1], outputRange: [0, -piece.rise, 32 + i * 2] }) },
            { rotate: progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${piece.spin}deg`] }) },
          ],
        }]} />
      ))}
    </View>
  );
}

export default function RewardWheel({ prize, focusRequired, preview, onContinue }: Props) {
  const { theme } = useTheme();
  const isTablet = useIsTablet();
  const { width: screenWidth } = useWindowDimensions();
  const wheelSize = Math.min(screenWidth - (isTablet ? 72 : 40), isTablet ? 520 : 360);
  const hubSize = wheelSize * 0.26;
  const pointerWidth = wheelSize * 0.09;
  const progress = useRef(new Animated.Value(0)).current;
  const burst = useRef(new Animated.Value(0)).current;
  const [landing] = useState(() => 4 * 360 - LANDING[prize.kind] * SLICE);
  const [phase, setPhase] = useState<'idle' | 'spinning' | 'revealed'>('idle');
  const [celebrating, setCelebrating] = useState(false);
  const [selection, setSelection] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const spinning = useRef(false);
  const submitting = useRef(false);
  const [title, detail] = prizeCopy(prize);
  const revealed = phase === 'revealed';

  const spin = async () => {
    if (spinning.current || phase !== 'idle') return;
    spinning.current = true;
    setPhase('spinning');
    const reduced = await AccessibilityInfo.isReduceMotionEnabled().catch(() => false);
    const finish = (withConfetti: boolean) => {
      progress.setValue(1);
      setPhase('revealed');
      if (!withConfetti) return;
      setCelebrating(true);
      burst.setValue(0);
      Animated.timing(burst, {
        toValue: 1, duration: 760, easing: Easing.linear, useNativeDriver: true,
      }).start(() => setCelebrating(false));
    };
    if (reduced) {
      finish(false);
      return;
    }
    progress.setValue(0);
    Animated.timing(progress, {
      toValue: 1, duration: 2100, easing: Easing.out(Easing.cubic),
      useNativeDriver: true, isInteraction: false,
    }).start(({ finished }) => { if (finished) finish(true); });
  };

  const collect = async () => {
    if (submitting.current || (focusRequired && !selection)) return;
    submitting.current = true;
    setBusy(true);
    setError('');
    try { await onContinue(selection); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not start your next board. Try again.'); }
    finally { submitting.current = false; setBusy(false); }
  };

  const rotate = progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${landing}deg`] });
  const action = preview ? 'Spin again' : 'Collect';
  const collectDisabled = busy || (!!focusRequired && !selection);

  return (
    <View style={[s.card, { width: wheelSize }]}>
      <Text style={[s.caption, { color: theme.primaryText, fontSize: isTablet ? 22 : 16 }]}>
        {preview ? 'Practice spin' : '9 of 9 solved'}
      </Text>
      <View style={[s.stage, { width: wheelSize, height: wheelSize }]} accessible accessibilityRole="image"
        accessibilityLabel="Prize wheel with Blitz, boost, theme and board slices">
        <View style={[StyleSheet.absoluteFill, revealed && s.dim]} pointerEvents="none">
          <Animated.View style={{ width: wheelSize, height: wheelSize, transform: [{ rotate }] }}>
            <Svg width={wheelSize} height={wheelSize} viewBox={`0 0 ${SIZE} ${SIZE}`}>
              {WHEEL_SLICES.map((slice, index) => (
                <Path key={index} d={wedgePath(index)} fill={slice.color} />
              ))}
              {WHEEL_SLICES.map((slice, index) => (
                <SliceLabel key={index} index={index} ink={slice.ink} />
              ))}
            </Svg>
          </Animated.View>
          <View style={s.pointer} pointerEvents="none">
            <Svg width={pointerWidth} height={pointerWidth * 0.72} viewBox="0 0 28 20">
              <Polygon points="14,20 0,0 28,0" fill={WHITE} />
            </Svg>
          </View>
          <View pointerEvents="none" style={[s.hub, {
            width: hubSize, height: hubSize, borderRadius: hubSize / 2,
            top: (wheelSize - hubSize) / 2, left: (wheelSize - hubSize) / 2,
          }]}>
            <FontAwesome6 name="chess-knight" iconStyle="solid" size={hubSize * 0.42} color={theme.accent} />
          </View>
        </View>
        {celebrating && <LandingConfetti progress={burst} />}
        {revealed && (
          <View style={[StyleSheet.absoluteFill, s.prizeSlot]} pointerEvents="box-none">
          <View style={[s.prize, { width: wheelSize * 0.56, backgroundColor: theme.panel, borderColor: theme.accent }]}>
            <Text style={[s.won, { color: theme.primaryText, fontSize: isTablet ? 18 : 15 }]}>Checkmate! You won</Text>
            <Text accessibilityLiveRegion="polite" style={[s.prizeTitle, { color: theme.accent, fontSize: isTablet ? 28 : 22, lineHeight: isTablet ? 34 : 28 }]}>{title}</Text>
            <Text style={[s.detail, { color: theme.primaryText, fontSize: isTablet ? 18 : 15 }]}>{preview ? 'Sample reward' : detail}</Text>
            {focusRequired && (
              <View style={s.choices} accessibilityRole="radiogroup" accessibilityLabel="Choose a tactic">
                {PUZZLE_THEMES.map(tactic => {
                  const selected = selection === tactic.key;
                  return (
                    <TouchableOpacity key={tactic.key} accessibilityRole="radio"
                      accessibilityState={{ checked: selected }} disabled={busy}
                      onPress={() => { setSelection(tactic.key); setError(''); }}
                      style={[s.choice, { borderColor: theme.hintBubble }, selected && { backgroundColor: theme.accent, borderColor: theme.accent }]}>
                      <Text style={[s.choiceText, { color: selected ? theme.onAccent : theme.primaryText }]}>{tactic.title}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
            {!!error && <Text accessibilityRole="alert" style={[s.error, { color: theme.primaryText }]}>{error}</Text>}
            <ChunkyButton title={action} accessibilityLabel={action} onPress={collect}
              disabled={collectDisabled} loading={busy} style={s.collect} />
          </View>
          </View>
        )}
      </View>
      <ChunkyButton title="SPIN" accessibilityLabel="SPIN" onPress={spin} disabled={phase !== 'idle'} style={s.spin} />
    </View>
  );
}

const s = StyleSheet.create({
  card: { alignSelf: 'center', alignItems: 'center', paddingVertical: 12 },
  caption: { fontFamily: 'Nunito', fontWeight: '700', textAlign: 'center' },
  stage: { marginTop: 12 },
  dim: { opacity: 0.4 },
  pointer: { position: 'absolute', top: '1%', left: 0, right: 0, alignItems: 'center', zIndex: 2 },
  hub: { position: 'absolute', zIndex: 2, alignItems: 'center', justifyContent: 'center',
    backgroundColor: WHEEL_HUB, borderWidth: 6, borderColor: MEDAL.gold },
  confetti: { position: 'absolute', top: '37%', width: 5, height: 9, borderRadius: 1 },
  prizeSlot: { zIndex: 3, alignItems: 'center', justifyContent: 'center' },
  prize: { alignItems: 'center', borderWidth: 3, borderRadius: 30, padding: 18 },
  won: { fontFamily: 'Nunito', fontWeight: '700', textAlign: 'center' },
  prizeTitle: { fontFamily: 'Nunito', fontWeight: '900', textAlign: 'center', marginTop: 6 },
  detail: { fontFamily: 'Nunito', fontWeight: '700', marginTop: 4, textAlign: 'center' },
  choices: { marginTop: 12, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  choice: { borderWidth: 1, paddingHorizontal: 12, minHeight: 44, justifyContent: 'center', borderRadius: 12 },
  choiceText: { fontFamily: 'Nunito', fontWeight: '800', fontSize: 15 },
  collect: { alignSelf: 'stretch', marginTop: 14 },
  spin: { alignSelf: 'stretch', marginTop: 18 },
  error: { fontFamily: 'Nunito', textAlign: 'center', fontSize: 16, marginTop: 10 },
});
