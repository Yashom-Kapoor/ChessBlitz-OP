import { Text, View } from 'react-native';
import { useTheme } from '@/context/ThemeContext';
import HomeIcon, { HomeIconName } from './HomeIcon';
import { useHomeLayout } from './layout';

/** The icon and caption above a Home card. */
export default function SectionTitle({ icon, caption }: { icon: HomeIconName; caption: string }) {
    const { theme } = useTheme();
    const { u, row, label } = useHomeLayout();
    return (
        <View style={[row, { paddingLeft: u(20), gap: u(14), minHeight: u(38) }]}>
            <HomeIcon name={icon} size={u(36)} color={theme.primaryText} />
            <Text accessibilityRole="header" style={label(28)}>{caption}</Text>
        </View>
    );
}
