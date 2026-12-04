/// <reference types="jest" />
import React, { act } from 'react';
import { create, ReactTestRenderer } from 'react-test-renderer';
import { ActivityIndicator, RefreshControl } from 'react-native';
import ClassroomScreen from '@/app/(tabs)/classroom';
import { getRankings } from '@/api/Rankings';

// Each test drives focus by hand: `focus()` re-runs the screen's focus effect like a tab visit.
let focusEffect: (() => void) | null = null;
jest.mock('expo-router', () => ({
  useRouter: () => ({ navigate: jest.fn() }),
  useFocusEffect: (callback: () => void) => { focusEffect = callback; require('react').useEffect(callback, [callback]); },
}));
jest.mock('@/context/UserContext', () => ({ useUser: () => ({ authUserId: 'alice' }) }));
jest.mock('@/api/Rankings', () => ({ getRankings: jest.fn() }));
jest.mock('@/hooks/useIsTablet', () => ({ useIsTablet: () => false }));
jest.mock('@/context/ThemeContext', () => ({ useTheme: () => ({ theme: require('@/constants/Themes').Themes.default }) }));
jest.mock('@/components/ThemeBackground', () => ({ __esModule: true, default: ({ children }: any) => children, themeBackground: () => undefined }));
jest.mock('@/components/rankings/Rank', () => () => null);
jest.mock('react-native-gesture-handler', () => ({ GestureHandlerRootView: require('react-native').View }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

let root: ReactTestRenderer;
const row = (name: string) => ({ userId: name, rank: 1, name, rating: 1200, avatarUrl: null, isYou: false });
const spinner = () => root.root.findAllByType(ActivityIndicator);
const labels = () => root.root.findAll(node => typeof node.props.accessibilityLabel === 'string')
  .map(node => String(node.props.accessibilityLabel));
const texts = () => root.root.findAllByType(require('react-native').Text).map(t => t.props.children);
const focus = async () => { await act(async () => { focusEffect?.(); }); };

beforeEach(() => {
  jest.clearAllMocks();
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(async () => { await act(async () => { root?.unmount(); }); });

test('a later visit refreshes the rankings in place instead of showing the full-screen spinner', async () => {
  (getRankings as jest.Mock).mockResolvedValue({ rankings: [row('Ada')], photosUnavailable: false });
  await act(async () => { root = create(<ClassroomScreen />); });
  expect(labels().some(label => label.includes('Ada'))).toBe(true);

  let finish!: (value: object) => void;
  (getRankings as jest.Mock).mockReturnValue(new Promise(resolve => { finish = resolve; }));
  await focus();
  expect(spinner()).toHaveLength(0);
  expect(labels().some(label => label.includes('Ada'))).toBe(true);
  await act(async () => { finish({ rankings: [row('Ada'), row('Bo')], photosUnavailable: false }); });
  expect(labels().some(label => label.includes('Ada'))).toBe(true);
  expect(labels().some(label => label.includes('Bo'))).toBe(true);
});

test('a failed refresh on a later visit keeps the rankings already shown', async () => {
  (getRankings as jest.Mock).mockResolvedValue({ rankings: [row('Ada')], photosUnavailable: false });
  await act(async () => { root = create(<ClassroomScreen />); });
  (getRankings as jest.Mock).mockRejectedValue(new Error('offline'));
  await focus();
  expect(labels().some(label => label.includes('Ada'))).toBe(true);
  expect(texts()).not.toContain('Could not load rankings. Pull down to try again.');
});

test('a failed pull-to-refresh still says so', async () => {
  (getRankings as jest.Mock).mockResolvedValue({ rankings: [row('Ada')], photosUnavailable: false });
  await act(async () => { root = create(<ClassroomScreen />); });
  (getRankings as jest.Mock).mockRejectedValue(new Error('offline'));
  await act(async () => { root.root.findByType(RefreshControl).props.onRefresh(); });
  expect(texts()).toContain('Could not load rankings. Pull down to try again.');
});

test('the first visit shows the spinner until rankings arrive', async () => {
  (getRankings as jest.Mock).mockReturnValue(new Promise(() => {}));
  await act(async () => { root = create(<ClassroomScreen />); });
  expect(spinner().length).toBeGreaterThan(0);
});
