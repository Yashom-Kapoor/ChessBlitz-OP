import { ReactNode, useState } from 'react';
import { ActivityIndicator, StyleProp, StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import * as Haptics from 'expo-haptics';
import { darken, EDGE_DARKEN } from '@/constants/PuzzleThemes';
import { WHITE } from '@/constants/Colors';
import { Themes } from '@/constants/Themes';
import { useTheme } from '@/context/ThemeContext';
import type { Theme } from '@/constants/Themes';
import { useIsTablet } from '@/hooks/useIsTablet';

/**
 * The app's button: one solid, fun color, a darker copy of its own shape shifted straight down
 * underneath (the edge that makes it a little 3D), and Nunito Black text. Pressing sinks the face
 * onto that edge. Round buttons get a curved edge because it's the same shape. Modeled on the Puzzle Ratings rows.
 * See DESIGN.md → Components → Buttons.
 */
type Size = 'sm' | 'md' | 'lg';

type Props = {
  title?: string;
  /** An icon beside the title. */
  icon?: ReactNode;
  /** Which side of the title the icon sits on. Defaults to start. */
  iconPosition?: 'start' | 'end';
  /** Replaces the title entirely, for buttons whose face is not just a label. */
  children?: ReactNode;
  onPress?: () => void;
  /** Face color, #RGB or #RRGGBB. Defaults to the theme's accent. */
  color?: string;
  /** Label and icon color. Defaults to `onAccent` on the accent, white on any other color. */
  textColor?: string;
  size?: Size;
  /** Label alignment. Defaults to center. */
  align?: 'center' | 'left';
  disabled?: boolean;
  /** Shows a spinner instead of the label and blocks presses. */
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  /** Overrides the size's corner radius, e.g. half the width for a circle. */
  radius?: number;
  /** The face fills the button's box: for buttons whose `style` sets a width and height. */
  fill?: boolean;
  /** Overrides the size's edge depth, e.g. a deeper edge under the round lesson nodes. */
  edge?: number;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
};

const SIZES: Record<Size, { phone: Metrics; tablet: Metrics }> = {
  sm: {
    phone: { minHeight: 44, radius: 16, edge: 4, paddingH: 16, paddingV: 8, font: 16, line: 22 },
    tablet: { minHeight: 52, radius: 20, edge: 5, paddingH: 20, paddingV: 10, font: 20, line: 26 },
  },
  md: {
    phone: { minHeight: 58, radius: 22, edge: 6, paddingH: 20, paddingV: 12, font: 20, line: 26 },
    tablet: { minHeight: 68, radius: 28, edge: 8, paddingH: 28, paddingV: 14, font: 24, line: 30 },
  },
  lg: {
    phone: { minHeight: 104, radius: 28, edge: 6, paddingH: 24, paddingV: 18, font: 26, line: 32 },
    tablet: { minHeight: 136, radius: 36, edge: 8, paddingH: 32, paddingV: 24, font: 32, line: 40 },
  },
};

type Metrics = { minHeight: number; radius: number; edge: number; paddingH: number; paddingV: number; font: number; line: number };

/**
 * The auth screens render before any ThemeProvider exists, so outside one the button falls back
 * to the default theme. `useTheme` always reads the context before it throws, so hook order holds.
 */
function useThemeIfProvided(): Partial<Theme> {
  try {
    return useTheme().theme;
  } catch {
    return Themes.default;
  }
}

export default function ChunkyButton({
  title, icon, iconPosition = 'start', children, onPress, color, textColor, size = 'md', align = 'center',
  disabled = false, loading = false, style, radius, fill = false, edge: edgeProp, accessibilityLabel, accessibilityHint, testID,
}: Props) {
  const theme = useThemeIfProvided();
  const isTablet = useIsTablet();
  const metrics = SIZES[size][isTablet ? 'tablet' : 'phone'];
  const face = color ?? theme.accent ?? Themes.default.accent;
  const label = textColor ?? (color ? WHITE : theme.onAccent ?? Themes.default.onAccent);
  const inactive = disabled || loading;
  const edge = edgeProp ?? metrics.edge;
  const corner = radius ?? metrics.radius;
  const [pressed, setPressed] = useState(false);

  return (
    <TouchableOpacity
      testID={testID}
      activeOpacity={1}
      onPress={onPress}
      onPressIn={() => {
        setPressed(true);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }}
      onPressOut={() => setPressed(false)}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      // The outer box never changes size: pressing only translates the face down onto its edge,
      // so nothing around the button moves and a caller's own margins are left alone.
      style={[{ opacity: disabled ? 0.5 : 1 }, style]}
    >
      <View style={{ paddingBottom: edge, flex: fill ? 1 : undefined }}>
      {/* The edge: the face's exact shape, darker, moved straight down by `edge`. */}
      <View pointerEvents="none" style={[styles.edge, { top: edge, borderRadius: corner, backgroundColor: darken(face, EDGE_DARKEN) }]} />
      <View style={[styles.base, {
        backgroundColor: face,
        borderRadius: corner,
        minHeight: fill ? undefined : metrics.minHeight - edge,
        flex: fill ? 1 : undefined,
        transform: [{ translateY: pressed ? edge : 0 }],
        paddingHorizontal: metrics.paddingH,
        paddingVertical: metrics.paddingV,
        justifyContent: align === 'left' ? 'flex-start' : 'center',
      }]}>
      {loading ? (
        <ActivityIndicator testID={testID && `${testID}-spinner`} color={label} style={styles.spinner} />
      ) : children ?? (
        <View style={[styles.content, { justifyContent: align === 'left' ? 'flex-start' : 'center' }]}>
          {iconPosition === 'start' && icon}
          {title !== undefined && (
            <Text style={[styles.title, { color: label, fontSize: metrics.font, lineHeight: metrics.line,
              textAlign: align, flexShrink: 1 }]}>
              {title}
            </Text>
          )}
          {iconPosition === 'end' && icon}
        </View>
      )}
      </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  base: { flexDirection: 'row', alignItems: 'center' },
  edge: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  content: { flexDirection: 'row', alignItems: 'center', gap: 10, flexGrow: 1 },
  title: { fontFamily: 'Nunito', fontWeight: '900' },
  spinner: { flexGrow: 1 },
});
