import type { ReactNode } from 'react';
import { AccessibilityRole, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/context/ThemeContext';
import { useIsTablet } from '@/hooks/useIsTablet';
import HomeIcon, { HomeIconName } from './home/HomeIcon';
import { tabletHomeScale } from './home/layout';

/**
 * The footer every screen ends with: the main tab bar, and the action bar on puzzle screens.
 * One look for both: a solid `panel` bar flush with the bottom edge, filled icons over short
 * Nunito labels. See DESIGN.md → Layout → Header and footer.
 */
export function useBottomBarMetrics() {
    const isTablet = useIsTablet();
    const compact = !isTablet;
    const { width, height } = useWindowDimensions();
    const { bottom, left, right } = useSafeAreaInsets();
    const scale = Math.min(tabletHomeScale(width - left - right), height / 1000);
    return {
        compact,
        iconSize: compact ? Math.max(20, Math.min(32, 72 * scale)) : 72 * scale,
        // A little room above the icons so they don't sit tight against the bar's top edge.
        paddingTop: compact ? 14 : 40 * scale,
        paddingBottom: compact ? bottom + 5 : Math.max(bottom, 79 * scale),
        paddingLeft: left + 24 * scale,
        paddingRight: right + 24 * scale,
        gap: compact ? 4 : 14 * scale,
        fontSize: compact ? 12 : 25 * scale,
        lineHeight: compact ? 16 : 36 * scale,
    };
}

export function BottomBar({ children, role }: { children: ReactNode; role?: AccessibilityRole }) {
    const { theme } = useTheme();
    const m = useBottomBarMetrics();
    return (
        <View accessibilityRole={role} style={{
            flexDirection: 'row',
            alignSelf: 'stretch',
            backgroundColor: theme.panel,
            paddingTop: m.paddingTop,
            paddingBottom: m.paddingBottom,
            paddingLeft: m.paddingLeft,
            paddingRight: m.paddingRight,
        }}>
            {children}
        </View>
    );
}

type ItemProps = {
    icon: HomeIconName;
    label: string;
    color: string;
    onPress: () => void;
    disabled?: boolean;
    role?: AccessibilityRole;
    selected?: boolean;
    accessibilityLabel?: string;
};

export function BottomBarItem({ icon, label, color, onPress, disabled = false, role = 'button', selected, accessibilityLabel }: ItemProps) {
    const m = useBottomBarMetrics();
    return (
        <TouchableOpacity accessibilityRole={role} accessibilityLabel={accessibilityLabel ?? label}
            accessibilityState={{ selected, disabled }} disabled={disabled} onPress={onPress}
            style={{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', gap: m.gap,
                opacity: disabled ? 0.35 : 1 }}>
            <HomeIcon name={icon} size={m.iconSize} color={color} />
            <Text numberOfLines={1} adjustsFontSizeToFit
                style={{ fontFamily: 'Nunito', fontWeight: '700', fontSize: m.fontSize, lineHeight: m.lineHeight, color }}>
                {label}
            </Text>
        </TouchableOpacity>
    );
}
