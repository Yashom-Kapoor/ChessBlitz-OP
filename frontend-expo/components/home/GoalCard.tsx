import { Text, View } from 'react-native';
import { useTheme } from '@/context/ThemeContext';
import { useHomeLayout } from './layout';
import SectionTitle from './SectionTitle';

/** Today's Goal: a placeholder until daily goals exist. */
export default function GoalCard() {
    const { theme } = useTheme();
    const { u, compact, cardInset, label } = useHomeLayout();
    return (
        <View>
            <SectionTitle icon="goal" caption="Today’s Goal" />
            <View style={{ marginTop: compact ? 10 : u(22), minHeight: compact ? 86 : u(131), borderRadius: u(32),
                backgroundColor: theme.panel, paddingHorizontal: cardInset, paddingVertical: compact ? 16 : u(22),
                justifyContent: 'center', gap: Math.max(8, u(10)) }}>
                <Text style={[label(26), { fontWeight: '700' }]}>Daily Task</Text>
                <View accessible={false} style={{ height: Math.max(8, u(16)), borderRadius: 12, backgroundColor: theme.background }} />
                <Text style={{ ...label(16), fontWeight: '600', color: `${theme.primaryText}CC` }}>Daily goals aren’t available yet.</Text>
            </View>
        </View>
    );
}
