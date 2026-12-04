import React, { useCallback, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useTheme } from '@/context/ThemeContext';
import { BLITZ_COLOR } from '@/constants/Blitz';
import type { BoardPrize } from '@/api/BoardReward';
import { PUZZLE_THEMES, RATED_BOARD_COLOR } from '@/constants/PuzzleThemes';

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

// Question marks are visual stops. The board already owns the prize when the spin begins.
const STOPS = 8;
const marks = Array.from({ length: STOPS }, (_, i) => {
  const angle = i * 2 * Math.PI / STOPS;
  return { left: `${50 + 36 * Math.sin(angle)}%` as const, top: `${50 - 36 * Math.cos(angle)}%` as const,
    transform: [{ rotate: `${i * 360 / STOPS}deg` }] };
});

const confettiColors = [BLITZ_COLOR, '#14B89A', '#FF6B4A', RATED_BOARD_COLOR];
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
  const progress = useRef(new Animated.Value(0)).current;
  const burst = useRef(new Animated.Value(0)).current;
  const [landing] = useState(() => (3 + Math.floor(Math.random() * STOPS) / STOPS) * 360);
  const landed = useRef(false);
  const [revealed, setRevealed] = useState(false);
  const [celebrating, setCelebrating] = useState(false);
  const [selection, setSelection] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const [title, detail] = prizeCopy(prize);

  useFocusEffect(useCallback(() => {
    if (landed.current) return;
    let active = true;
    let animation: Animated.CompositeAnimation | undefined;
    const timing = { useNativeDriver: Platform.OS !== 'web', isInteraction: false };
    const reveal = (withConfetti: boolean) => {
      if (!active) return;
      landed.current = true;
      progress.setValue(1);
      setRevealed(true);
      if (withConfetti) {
        setCelebrating(true);
        animation = Animated.timing(burst, { ...timing, toValue: 1, duration: 760, easing: Easing.linear });
        animation.start(() => { if (active) setCelebrating(false); });
      }
    };
    const spin = async () => {
      const reduced = await AccessibilityInfo.isReduceMotionEnabled().catch(() => false);
      if (!active) return;
      if (reduced) { reveal(false); return; }
      progress.setValue(0);
      animation = Animated.timing(progress, {
        ...timing, toValue: 1, duration: 2100, easing: Easing.out(Easing.cubic),
      });
      animation.start(({ finished }) => { if (finished) reveal(true); });
    };
    void spin();
    return () => { active = false; animation?.stop(); setCelebrating(false); };
  }, [progress, burst]));

  const nextBoard = async () => {
    if (submitting.current || (focusRequired && !selection)) return;
    submitting.current = true;
    setBusy(true);
    setError('');
    try { await onContinue(selection); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not start your next board. Try again.'); }
    finally { submitting.current = false; setBusy(false); }
  };
  const rotate = progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${landing}deg`] });
  const disabled = busy || (!!focusRequired && !selection);
  const action = preview ? 'Spin again' : 'Start next board';

  return (
    <View style={s.card}>
      <Text accessibilityRole="header" style={[s.heading, { color: theme.titleText }]}>Reward Wheel</Text>
      <Text style={[s.detail, { color: theme.primaryText }]}>{preview ? 'Practice spin' : '9 of 9 solved'}</Text>
      <View style={s.stage} accessible accessibilityRole="image" accessibilityLabel="Prize wheel with eight question marks">
        <Animated.View style={[s.disk, { transform: [{ rotate }] }]}>
          {marks.map((mark, i) => (
            <View key={i} style={[s.mark, mark]}>
              <Text allowFontScaling={false} style={s.question}>?</Text>
            </View>
          ))}
          <View style={s.hub} />
        </Animated.View>
        <View style={[s.pointer, { borderTopColor: theme.titleText }]} />
        {celebrating && <LandingConfetti progress={burst} />}
      </View>
      <View style={s.receipt} accessibilityLiveRegion="polite">
        <Text style={[s.result, { color: theme.titleText }]}>{revealed ? title : 'Spinning…'}</Text>
        {revealed && <Text style={[s.detail, { color: theme.primaryText }]}>{preview ? 'Sample reward' : detail}</Text>}
      </View>
      {revealed && <>
        {focusRequired && <View style={s.choices} accessibilityRole="radiogroup" accessibilityLabel="Choose a tactic">
          {prize.kind !== 'theme_focus' && <Text style={[s.detail, { color: theme.primaryText }]}>Choose a tactic for your next nine puzzles.</Text>}
          {PUZZLE_THEMES.map(tactic => (
            <TouchableOpacity key={tactic.key} accessibilityRole="radio" accessibilityState={{ checked: selection === tactic.key }}
              disabled={busy} onPress={() => { setSelection(tactic.key); setError(''); }}
              style={[s.choice, { borderColor: theme.hintBubble }, selection === tactic.key && s.selected]}>
              <Text style={[s.choiceText, { color: selection === tactic.key ? '#FFFFFF' : theme.primaryText }]}>{tactic.title}</Text>
            </TouchableOpacity>
          ))}
        </View>}
        {!!error && <Text accessibilityRole="alert" style={[s.error, { color: theme.primaryText }]}>{error}</Text>}
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={action}
          accessibilityState={{ disabled, busy }} disabled={disabled} onPress={nextBoard}
          style={[s.button, disabled && s.disabled]}>
          <Text style={s.buttonText}>{busy ? 'Starting…' : action}</Text>
        </TouchableOpacity>
      </>}
    </View>
  );
}

const s = StyleSheet.create({
  card: { alignSelf: 'center', alignItems: 'center', width: '100%', maxWidth: 400, paddingVertical: 12 },
  heading: { fontFamily: 'Nunito', fontWeight: '900', fontSize: 30, textAlign: 'center' },
  detail: { fontFamily: 'Nunito', fontWeight: '700', fontSize: 16, marginTop: 3, textAlign: 'center' },
  stage: { width: '100%', maxWidth: 244, aspectRatio: 1, marginTop: 24, alignItems: 'center', justifyContent: 'center' },
  disk: { width: '90%', height: '90%', borderRadius: 999, alignItems: 'center', justifyContent: 'center',
    backgroundColor: RATED_BOARD_COLOR },
  mark: { position: 'absolute', width: 32, height: 36, marginLeft: -16, marginTop: -18,
    alignItems: 'center', justifyContent: 'center' },
  question: { fontFamily: 'Nunito', fontWeight: '900', color: '#FFFFFF', fontSize: 28, lineHeight: 36,
    includeFontPadding: false },
  hub: { width: 14, height: 14, borderRadius: 7, backgroundColor: '#FFFFFF' },
  pointer: { position: 'absolute', top: 0, width: 0, height: 0, borderLeftWidth: 9, borderRightWidth: 9,
    borderTopWidth: 19, borderLeftColor: 'transparent', borderRightColor: 'transparent' },
  confetti: { position: 'absolute', top: '37%', width: 5, height: 9, borderRadius: 1 },
  receipt: { marginTop: 12, alignItems: 'center' },
  result: { fontFamily: 'Nunito', fontWeight: '900', fontSize: 22, textAlign: 'center' },
  choices: { marginTop: 16, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  choice: { borderWidth: 1, paddingHorizontal: 12, minHeight: 44, justifyContent: 'center', borderRadius: 12 },
  selected: { backgroundColor: RATED_BOARD_COLOR, borderColor: RATED_BOARD_COLOR },
  choiceText: { fontFamily: 'Nunito', fontWeight: '800', fontSize: 15 },
  button: { marginTop: 20, minWidth: 156, minHeight: 48, borderRadius: 16, backgroundColor: RATED_BOARD_COLOR,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  buttonText: { fontFamily: 'Nunito', fontWeight: '900', fontSize: 17, color: '#FFFFFF' },
  disabled: { opacity: .55 },
  error: { fontFamily: 'Nunito', textAlign: 'center', fontSize: 16, marginTop: 10 },
});
