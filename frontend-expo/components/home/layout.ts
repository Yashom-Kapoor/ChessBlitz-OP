import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/context/ThemeContext';

/** How much to scale Home's tablet design (drawn at 912pt wide) for a screen this wide. */
export const tabletHomeScale = (width: number) => Math.min(width, 1024) / 912;

/**
 * Home's measurements for this screen. Wide screens scale the 912pt tablet design; screens under
 * 600pt (phones) switch to fixed, readable sizes.
 */
export function useHomeLayout() {
    const { theme } = useTheme();
    const { width } = useWindowDimensions();
    const { left, right } = useSafeAreaInsets();
    const usableWidth = width - left - right;
    const scale = tabletHomeScale(usableWidth);
    const u = (value: number) => value * scale;
    const compact = usableWidth < 600;
    const sideInset = compact ? (usableWidth < 360 ? 16 : 22) : (usableWidth - u(746)) / 2;
    const contentWidth = usableWidth - 2 * sideInset;
    const tileGap = compact ? 16 : u(47);
    const tileHeight = (contentWidth - tileGap) / 2 * (313 / 349);

    return {
        u,
        compact,
        content: { width: contentWidth, alignSelf: 'center' as const },
        spacing: compact ? 18 : u(32),
        tileGap,
        tileHeight,
        iconSize: Math.min(u(118) + (compact ? 8 : 0), tileHeight * 0.43),
        cardInset: compact ? 18 : u(38),
        row: { flexDirection: 'row' as const, alignItems: 'center' as const },
        /** Home's heavy Nunito text at a design size, in `color` (the theme's text by default). */
        label: (size: number, color: string = theme.primaryText) => ({
            fontFamily: 'Nunito', fontWeight: '900' as const, color,
            fontSize: compact ? Math.max(14, u(size) + (size >= 26 ? 3 : 0)) : u(size),
        }),
    };
}

export type HomeLayout = ReturnType<typeof useHomeLayout>;
