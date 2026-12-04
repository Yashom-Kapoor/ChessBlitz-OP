import GlassBlurView from '@/components/GlassBlurView';
import HomeIcon from '@/components/home/HomeIcon';
import ChunkyButton from '@/components/ui/ChunkyButton';
import GlobalStyle from '@/context/GlobalStyle';
import { useTheme } from '@/context/ThemeContext';
import { modeColors, SHADOW } from '@/constants/Colors';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, FadeOut, ReduceMotion } from 'react-native-reanimated';

interface SolvedPromptProps {
    visible: boolean;
    onRestart: () => void;
    onExit: () => void;
    isTablet: boolean;
}

/** Shown over the board once a puzzle is solved: play it again, or go back. The green twin of WrongMovePrompt. */
export default function SolvedPrompt({ visible, onRestart, onExit, isTablet }: SolvedPromptProps) {
    const { theme } = useTheme();
    const textStyles = GlobalStyle(theme, isTablet);
    const colors = modeColors(theme);
    const radius = isTablet ? 30 : 20;
    const iconSize = isTablet ? 26 : 22;

    if (!visible) {
        return null;
    }

    return (
        <Animated.View
            testID="solved-prompt"
            entering={FadeInDown.duration(180)
                .withInitialValues({ opacity: 0, transform: [{ translateY: 12 }] })
                .reduceMotion(ReduceMotion.System)}
            exiting={FadeOut.duration(130).reduceMotion(ReduceMotion.System)}
            accessibilityLiveRegion="polite"
            style={[
                styles.container,
                {
                    borderColor: colors.successBorder,
                    borderRadius: radius,
                    bottom: isTablet ? 24 : 12,
                    left: isTablet ? 24 : 12,
                    padding: isTablet ? 22 : 16,
                    right: isTablet ? 24 : 12,
                },
            ]}
        >
            <GlassBlurView theme={theme} isTablet={isTablet} color={theme.background} borderRadius={radius} />
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, {
                backgroundColor: colors.successWash,
                borderRadius: radius,
            }]} />

            <View style={styles.feedbackRow}>
                <View style={[styles.mark, {
                    backgroundColor: colors.successMark,
                    width: isTablet ? 50 : 40,
                    height: isTablet ? 50 : 40,
                    borderRadius: isTablet ? 25 : 20,
                }]}>
                    <HomeIcon name="check" size={iconSize} color={colors.success} />
                </View>
                <View style={styles.message}>
                    <Text accessibilityRole="header" style={[textStyles.h2, styles.heading, { color: colors.success }]}>Solved!</Text>
                    <Text style={[textStyles.h5, styles.description, { color: theme.primaryText }]}>
                        Nice work. Play it again or head back.
                    </Text>
                </View>
            </View>

            <View style={[styles.actions, { gap: isTablet ? 16 : 12 }]}>
                <ChunkyButton testID="solved-restart" title="Restart" accessibilityHint="Plays this puzzle again from the start"
                    color={theme.panel} textColor={theme.primaryText} onPress={onRestart} style={styles.action}
                    icon={<HomeIcon name="reset" size={iconSize} color={theme.primaryText} />} />
                <ChunkyButton testID="solved-exit" title="Exit" accessibilityHint="Goes back to your puzzles"
                    onPress={onExit} style={styles.action} iconPosition="end"
                    icon={<HomeIcon name="arrowRight" size={iconSize} color={theme.onAccent} />} />
            </View>
        </Animated.View>
    );
}

const styles = StyleSheet.create({
    container: {
        borderWidth: 1,
        boxShadow: `0 8px 24px ${SHADOW}45`,
        gap: 16,
        position: 'absolute',
        zIndex: 50,
    },
    feedbackRow: { alignItems: 'center', flexDirection: 'row', gap: 12 },
    mark: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    message: { flex: 1, minWidth: 0 },
    heading: { fontWeight: '800' },
    description: { marginTop: 3 },
    actions: { flexDirection: 'row' },
    action: { flex: 1 },
});
