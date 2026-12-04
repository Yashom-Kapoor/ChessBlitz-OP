import { Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '@/context/ThemeContext';
import HomeIcon from './HomeIcon';
import { useHomeLayout } from './layout';

const SHORTCUTS = { lessons: '/(tabs)/lessons', puzzles: '/(tabs)/puzzles' } as const;

/** The two big tiles that open the Lessons and Puzzles tabs. */
export default function ShortcutTiles() {
    const router = useRouter();
    const { theme } = useTheme();
    const { u, compact, row, tileGap, tileHeight, iconSize, label } = useHomeLayout();
    return (
        <View style={[row, { gap: tileGap }]}>
            {(Object.keys(SHORTCUTS) as (keyof typeof SHORTCUTS)[]).map(name => (
                <TouchableOpacity key={name} accessibilityRole="button" accessibilityLabel={`Open ${name}`}
                    onPress={() => router.navigate(SHORTCUTS[name])}
                    style={{ flex: 1, minHeight: tileHeight, paddingVertical: compact ? 14 : u(32), borderRadius: u(33),
                        backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center', gap: u(10) }}>
                    <HomeIcon name={name} size={iconSize} color={theme.onAccent} />
                    <Text style={label(43, theme.onAccent)}>{name}</Text>
                </TouchableOpacity>
            ))}
        </View>
    );
}
