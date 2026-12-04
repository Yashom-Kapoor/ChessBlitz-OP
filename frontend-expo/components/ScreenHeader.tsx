import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import HomeIcon from '@/components/home/HomeIcon';
import { modeColors } from '@/constants/Colors';
import { layout } from '@/constants/Layout';
import { useTheme } from '@/context/ThemeContext';
import { useIsTablet } from '@/hooks/useIsTablet';

/**
 * The header on screens pushed over the tabs (puzzles, lessons). It uses the same frame as the
 * tabs' TopBar: a solid `panel` bar under the status bar with a hairline below. A back button
 * sits on the left and the title is centred. See DESIGN.md → Layout → Header and footer.
 */
export default function ScreenHeader({ title }: { title?: string }) {
    const { theme } = useTheme();
    const router = useRouter();
    const insets = useSafeAreaInsets();
    const isTablet = useIsTablet();
    const header = layout(isTablet).header;
    const side = header.sideButton;

    return (
        <View style={[styles.bar, {
            paddingTop: insets.top + header.paddingTop,
            paddingBottom: header.paddingBottom,
            paddingHorizontal: header.paddingHorizontal,
            backgroundColor: theme.panel,
            borderBottomColor: modeColors(theme).hairline,
        }]}>
            <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={8}
                onPress={() => router.back()}
                style={({ pressed }) => [styles.back, { width: side, height: side, opacity: pressed ? 0.6 : 1 }]}>
                <HomeIcon name="arrowLeft" size={header.backIconSize} color={theme.primaryText} />
            </Pressable>
            <Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit
                style={[styles.title, { color: theme.primaryText, fontSize: header.titleSize }]}>
                {title}
            </Text>
            {/* Balances the back button so the title sits in the true centre. */}
            <View style={{ width: side }} />
        </View>
    );
}

const styles = StyleSheet.create({
    bar: {
        flexDirection: 'row',
        alignItems: 'center',
        borderBottomWidth: StyleSheet.hairlineWidth,
        gap: 12,
    },
    back: { alignItems: 'center', justifyContent: 'center' },
    title: { flex: 1, fontFamily: 'Nunito', fontWeight: '900', textAlign: 'center' },
});
