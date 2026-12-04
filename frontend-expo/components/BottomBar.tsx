import type { ReactNode } from 'react';
import { AccessibilityRole, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/context/ThemeContext';
import { useIsTablet } from '@/hooks/useIsTablet';
import HomeIcon, { HomeIconName } from './home/HomeIcon';
import { tabletHomeScale } from './home/layout';
import { layout } from '@/constants/Layout';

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
    const f = layout(isTablet).footer;
    // Small phones shrink the icons a little; tablets use the fixed sizes in constants/Layout.ts.
    const phoneScale = Math.min(tabletHomeScale(width - left - right), height / 1000);
    const iconSize = compact ? Math.max(20, Math.min(f.iconSize, 72 * phoneScale)) : f.iconSize;
    const side = compact ? 24 * phoneScale : f.paddingSide;
    // A little room above the icons so they don't sit tight against the bar's top edge.
    const paddingTop = f.paddingTop;
    const paddingBottom = bottom + f.extraBottom;
    return {
        compact,
        iconSize,
        paddingTop,
        paddingBottom,
        paddingLeft: left + side,
        paddingRight: right + side,
        gap: f.gap,
        fontSize: f.fontSize,
        lineHeight: f.lineHeight,
        /** The whole bar's height, for screens that size their content to fit above it. */
        height: paddingTop + iconSize + f.gap + f.lineHeight + paddingBottom,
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
