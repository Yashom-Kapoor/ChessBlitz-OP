import { Tabs } from 'expo-router';
import { Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/context/ThemeContext';
import HomeIcon, { HomeIconName } from './home/HomeIcon';
import { homePalette, tabletHomeScale } from './home/TabletHome';

const tabs = ['lessons', 'puzzles', 'home', 'classroom', 'shop'] as const;

export default function IpadPagesBar({ compact = false }: { compact?: boolean }) {
    const { theme } = useTheme();
    const { width, height } = useWindowDimensions();
    const { bottom, left, right } = useSafeAreaInsets();
    const scale = Math.min(tabletHomeScale(width - left - right), height / 1000);
    const iconSize = compact ? Math.max(20, Math.min(32, 72 * scale)) : 72 * scale;
    return (
        <Tabs screenOptions={{
            headerShown: false,
            sceneStyle: { backgroundColor: theme.background },
        }} tabBar={({ state, emitter, navigateToTab }) => (
            <View accessibilityRole="tablist" style={{
                flexDirection: 'row',
                backgroundColor: homePalette.panel,
                paddingTop: compact ? 9 : 32 * scale,
                paddingBottom: compact ? bottom + 5 : Math.max(bottom, 79 * scale),
                paddingLeft: left + 24 * scale,
                paddingRight: right + 24 * scale,
            }}>
                {tabs.map(name => {
                    const route = state.routes.find(item => item.name === name);
                    if (!route) return null;
                    const focused = state.routes[state.index]?.key === route.key;
                    const color = focused ? homePalette.accent : homePalette.text;
                    return (
                        <TouchableOpacity key={route.key} accessibilityRole="tab" accessibilityState={{ selected: focused }}
                            onPress={() => {
                                const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                                if (!focused && !event.defaultPrevented) navigateToTab(route.key);
                            }}
                            style={{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', gap: compact ? 4 : 14 * scale }}>
                            <HomeIcon name={name satisfies HomeIconName} size={iconSize} color={color} />
                            <Text numberOfLines={1} adjustsFontSizeToFit
                                style={{ fontFamily: 'Nunito', fontWeight: '700', fontSize: compact ? 12 : 25 * scale, lineHeight: compact ? 16 : 36 * scale, color }}>{name}</Text>
                        </TouchableOpacity>
                    );
                })}
            </View>
        )}>
            {tabs.map(name => <Tabs.Screen key={name} name={name} />)}
        </Tabs>
    );
}
