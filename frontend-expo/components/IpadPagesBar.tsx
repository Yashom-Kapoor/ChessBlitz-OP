import { Tabs } from 'expo-router';
import { useTheme } from '@/context/ThemeContext';
import { TAB_ROUTES, tabColor } from '@/constants/tabs';
import { BottomBar, BottomBarItem } from './BottomBar';

/**
 * The main tab bar, on phone and tablet alike; its look is shared with the puzzle action bar.
 * The selected tab lights up in its own colour (`constants/tabs.ts`).
 */
export default function IpadPagesBar() {
    const { theme } = useTheme();
    return (
        <Tabs screenOptions={{
            headerShown: false,
            sceneStyle: { backgroundColor: theme.background },
        }} tabBar={({ state, emitter, navigateToTab }) => (
            <BottomBar role="tablist">
                {TAB_ROUTES.map(name => {
                    const route = state.routes.find(item => item.name === name);
                    if (!route) return null;
                    const focused = state.routes[state.index]?.key === route.key;
                    return (
                        <BottomBarItem key={route.key} role="tab" selected={focused} icon={name} label={name}
                            color={focused ? tabColor(name, theme.dark) : theme.primaryText}
                            onPress={() => {
                                const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                                if (!focused && !event.defaultPrevented) navigateToTab(route.key);
                            }} />
                    );
                })}
            </BottomBar>
        )}>
            {TAB_ROUTES.map(name => <Tabs.Screen key={name} name={name} />)}
        </Tabs>
    );
}
