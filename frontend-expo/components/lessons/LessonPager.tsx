import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import ChunkyButton from '@/components/ui/ChunkyButton';
import HomeIcon from '@/components/home/HomeIcon';
import { useTheme } from '@/context/ThemeContext';
import { useIsTablet } from '@/hooks/useIsTablet';

type Props = {
    onBack: () => void;
    onForward: () => void;
    canGoBack: boolean;
    canGoForward: boolean;
    /** The last page: Next becomes Complete. */
    isLast: boolean;
    style?: StyleProp<ViewStyle>;
};

/** Previous / Next under every lesson page, text or puzzle. */
export default function LessonPager({ onBack, onForward, canGoBack, canGoForward, isLast, style }: Props) {
    const { theme } = useTheme();
    const isTablet = useIsTablet();
    const iconSize = isTablet ? 26 : 20;

    return (
        <View style={[styles.row, { gap: isTablet ? 30 : 20 }, style]}>
            <ChunkyButton style={styles.half} title="Previous" onPress={onBack} disabled={!canGoBack}
                color={theme.panel} textColor={theme.primaryText}
                icon={<HomeIcon name="arrowLeft" size={iconSize} color={theme.primaryText} />} />
            <ChunkyButton style={styles.half} title={isLast ? 'Complete' : 'Next'} onPress={onForward}
                disabled={!canGoForward} iconPosition="end"
                icon={<HomeIcon name={isLast ? 'check' : 'arrowRight'} size={iconSize} color={theme.onAccent} />} />
        </View>
    );
}

const styles = StyleSheet.create({
    row: { flexDirection: 'row', width: '100%' },
    half: { flex: 1 },
});
