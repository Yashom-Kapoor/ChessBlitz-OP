import { Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { darken, EDGE_DARKEN } from '@/constants/PuzzleThemes';
import { WHITE } from '@/constants/Colors';
import { useTheme } from '@/context/ThemeContext';
import { useIsTablet } from '@/hooks/useIsTablet';

/** Matches ChunkyButton's `sm` size, so the toggle sits at the same height as a small button. */
const METRICS = {
  phone: { height: 44, edge: 4, radius: 16, inset: 4, font: 16, line: 22 },
  tablet: { height: 52, edge: 5, radius: 20, inset: 5, font: 20, line: 26 },
};

type Props = {
  options: readonly string[];
  /** Index of the selected option. */
  value: number;
  onChange: (index: number) => void;
  /** Face of the selected option, #RRGGBB. White text must read on it. */
  color: string;
};

/**
 * Switches between views of one page, such as the Shop's Board and Piece themes. It is a toggle,
 * not a row of buttons (DESIGN.md → Components), but it borrows the chunky look: the selected
 * option is a solid face standing on a darker copy of itself, in a track of the theme's panel.
 */
export default function SegmentedToggle({ options, value, onChange, color }: Props) {
  const { theme } = useTheme();
  const m = METRICS[useIsTablet() ? 'tablet' : 'phone'];

  return (
    <View accessibilityRole="tablist" style={[styles.track, {
      backgroundColor: theme.panel, padding: m.inset, borderRadius: m.radius + m.inset,
    }]}>
      {options.map((label, index) => {
        const selected = index === value;
        return (
          <Pressable key={label} accessibilityRole="tab" accessibilityState={{ selected }} accessibilityLabel={label}
            style={[styles.option, { height: m.height }]}
            onPress={() => {
              if (selected) return;
              Haptics.selectionAsync().catch(() => {});
              onChange(index);
            }}>
            {selected && <View style={[styles.edge, { top: m.edge, borderRadius: m.radius, backgroundColor: darken(color, EDGE_DARKEN) }]} />}
            <View style={[styles.face, { bottom: m.edge, borderRadius: m.radius, backgroundColor: selected ? color : undefined }]}>
              <Text numberOfLines={1} style={[styles.label, {
                fontSize: m.font, lineHeight: m.line, color: selected ? WHITE : theme.primaryText,
              }]}>
                {label}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row' },
  option: { flex: 1 },
  edge: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  face: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  label: { fontFamily: 'Nunito', fontWeight: '900' },
});
