import React from 'react';
import { View, Text, StyleSheet, Image } from 'react-native';
import ChunkyButton from '@/components/ui/ChunkyButton';
import { useTheme } from '@/context/ThemeContext';
import { useRouter } from 'expo-router';
import GlobalStyle from '@/context/GlobalStyle';
import { useIsTablet } from '@/hooks/useIsTablet';
import { SHADOW } from '@/constants/Colors';

interface LessonProps {
    name: string;
    description: string;
    id: number;
    icon?: any;
    offset: any;
    available: boolean;
    onPress?: () => void;
}

export default function Lesson({ name, description, id, icon, offset, available, onPress }: LessonProps) {
    const { theme } = useTheme();
    const isTablet = useIsTablet();
    const borderRadius = isTablet ? 30 : 20;

    const router = useRouter();

    const styles = GlobalStyle(theme, isTablet);
    const localStyles = StyleSheet.create({
        node: {
            flex: 1,
            justifyContent: 'center',
            alignItems: 'center',
        },
        card: {
            borderRadius: borderRadius,
            padding: 20,
            width: '100%',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 16,
            shadowColor: SHADOW,
            shadowOpacity: 0.1,
            shadowRadius: 4,
        },
        textContainer: {
            flex: 1,
            flexDirection: 'column',
            gap: 4,
        },
        icon: {
            width: '65%',
            height: '65%',
            resizeMode: 'contain',
            tintColor: theme.buttonShadow,
            opacity: 0.3,
        },
    });

    const size = isTablet ? 150 : 100;
    // A deeper edge than a normal button so the curve under the circle reads. The box is that much
    // taller than the face, so the face stays a true circle before the squash below.
    const edge = isTablet ? 18 : 13;
    // Squashed vertically so the node reads like a coin seen at an angle, not straight down.
    // (A border radius can't draw an ellipse; scaling a circle can.) The label is scaled back up.
    const squash = 0.78;
    // A lesson node on the map is a round chunky button in the board's light (dark themes) or dark
    // (light themes) square colour, so the path reads like squares you step along.
    const face = theme.dark ? theme.player1Square : theme.player2Square;

    return (
        <ChunkyButton fill radius={size / 2} edge={edge} color={face} textColor={theme.secondaryText} onPress={onPress}
            accessibilityLabel={`Lesson ${id}: ${name}${available ? '' : ', locked'}`}
            style={{ position: 'absolute', left: '50%', top: 60, width: size, height: size + edge,
                opacity: available ? 1 : 0.3,
                transform: `translate(${offset.x - size / 2}px, ${offset.y - size / 2}px) scaleY(${squash})` }}>
            <View style={[localStyles.node, { transform: [{ scaleY: 1 / squash }] }]}>
                {icon && <Image source={icon} style={localStyles.icon} />}
                <Text style={{ ...styles.title, position: 'absolute', textAlign: 'center', color: theme.secondaryText, padding: 0 }}>{id}</Text>
            </View>
        </ChunkyButton>
    );
}