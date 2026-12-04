import React, { act } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { Pressable, Text } from 'react-native';
import ClassroomScreen from '@/app/(tabs)/classroom';
import { getRankings } from '@/api/Rankings';

jest.mock('@/api/Rankings', () => ({ getRankings: jest.fn() }));
jest.mock('@/context/UserContext', () => ({ useUser: () => ({ authUserId: 'alice' }) }));
jest.mock('@/context/ThemeContext', () => ({ useTheme: () => ({ theme: require('@/constants/Themes').Themes.default }) }));
jest.mock('@/components/ThemeBackground', () => ({ __esModule: true, default: ({ children }: any) => children }));
jest.mock('@/hooks/useIsTablet', () => ({ useIsTablet: () => false }));
jest.mock('react-native-gesture-handler', () => ({ GestureHandlerRootView: require('react-native').View }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('expo-router', () => ({
  useRouter: () => ({}),
  useFocusEffect: (callback: () => void) => require('react').useEffect(callback, [callback]),
}));

test('opens Overall on the left and fetches Weekly only when its tab is selected', async () => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  jest.mocked(getRankings).mockResolvedValue({ rankings: [], classroom: null, photosUnavailable: false });
  let screen!: ReactTestRenderer;
  await act(async () => { screen = create(<ClassroomScreen />); });
  try {
    const tabs = () => screen.root.findAllByType((Pressable as any).type ?? Pressable)
      .filter(node => node.props.accessibilityRole === 'tab');
    expect(tabs().map(tab => tab.findByType(Text).props.children)).toEqual(['Overall', 'Weekly']);
    expect(tabs().map(tab => tab.props.accessibilityState.selected)).toEqual([true, false]);
    expect(jest.mocked(getRankings).mock.calls).toEqual([['overall']]);
    await act(async () => { tabs()[1].props.onPress(); });
    expect(tabs().map(tab => tab.props.accessibilityState.selected)).toEqual([false, true]);
    await act(async () => { tabs()[0].props.onPress(); });
    expect(jest.mocked(getRankings).mock.calls).toEqual([['overall'], ['weekly'], ['overall']]);
  } finally {
    await act(async () => { screen.unmount(); });
  }
});
