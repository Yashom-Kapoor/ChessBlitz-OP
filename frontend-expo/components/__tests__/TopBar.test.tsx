/// <reference types="jest" />
import React, { act } from 'react';
import { Text } from 'react-native';
import { create, ReactTestRenderer } from 'react-test-renderer';
import TopBar, { formatElo } from '../TopBar';

const mockNavigate = jest.fn();
let mockUser: any;
let mockCurrency = 0;

jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: mockNavigate }) }));
let mockGuest = false;
jest.mock('@/context/UserContext', () => ({ useUser: () => ({ userData: mockUser, isGuest: mockGuest }) }));
jest.mock('@/context/ShopContext', () => ({ useShop: () => ({ currency: mockCurrency }) }));
jest.mock('@/context/ThemeContext', () => ({ useTheme: () => ({ theme: require('@/constants/Themes').Themes.mint }) }));
jest.mock('@/hooks/useIsTablet', () => ({ useIsTablet: () => false }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../home/HomeIcon', () => () => null);

let root: ReactTestRenderer;
const texts = () => root.root.findAllByType(Text).map(t => t.props.children);

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  mockNavigate.mockClear();
  mockCurrency = 1250;
  mockGuest = false;
  mockUser = { name: 'Alex Parker', leaderboardName: null, avatarUrl: null, overallRating: 1487.6 };
});
afterEach(async () => { await act(async () => { root.unmount(); }); });

test('shows blitz and rounded elo', async () => {
  await act(async () => { root = create(<TopBar />); });
  expect(texts()).toEqual(expect.arrayContaining([1250, '1488']));
});

test('shows only the first name, falling back to the nickname', async () => {
  await act(async () => { root = create(<TopBar />); });
  expect(texts()).toContain('Alex');
  expect(texts()).not.toContain('Alex Parker');
  mockUser = { ...mockUser, name: '', leaderboardName: 'Knight Rider' };
  await act(async () => { root.update(<TopBar />); });
  expect(texts()).toContain('Knight');
});

test('shows no page title: just the name and the stats', async () => {
  await act(async () => { root = create(<TopBar />); });
  expect(root.root.findAllByProps({ testID: 'top-bar-title' })).toHaveLength(0);
  expect(texts()).not.toContain('Home');
});

test('tapping the name and photo opens the profile tab', async () => {
  await act(async () => { root = create(<TopBar />); });
  await act(async () => { root.root.findByProps({ testID: 'top-bar-profile' }).props.onPress(); });
  expect(mockNavigate).toHaveBeenCalledWith('/profile');
});

test('formatElo shows a dash until the rating is numeric', () => {
  expect(formatElo('Loading...')).toBe('—');
  expect(formatElo(null)).toBe('—');
  expect(formatElo('1500')).toBe('1500');
});

test('while a puzzle save is in flight, blitz and elo show spinners instead of stale numbers', async () => {
  await act(async () => { root = create(<TopBar updating />); });
  expect(texts()).not.toContain(1250);
  expect(texts()).not.toContain('1488');
  expect(root.root.findAllByProps({ testID: 'top-bar-blitz-updating' }).length).toBeGreaterThan(0);
  expect(root.root.findAllByProps({ testID: 'top-bar-elo-updating' }).length).toBeGreaterThan(0);
  expect(root.root.findAllByProps({ accessibilityLabel: 'Blitz updating' }).length).toBeGreaterThan(0);
  await act(async () => { root.update(<TopBar />); });
  expect(texts()).toEqual(expect.arrayContaining([1250, '1488']));
  expect(root.root.findAllByProps({ testID: 'top-bar-blitz-updating' })).toHaveLength(0);
});

test('follows the Shop theme: the bar is the theme panel and its text the theme text', async () => {
  const { Themes } = require('@/constants/Themes');
  await act(async () => { root = create(<TopBar />); });
  const bar = root.root.findByProps({ testID: 'top-bar' });
  expect(bar.props.style).toEqual(expect.arrayContaining([expect.objectContaining({ backgroundColor: Themes.mint.panel })]));
  const name = root.root.findAllByType(Text).find(t => t.props.children === 'Alex');
  expect(name?.props.style).toEqual(expect.arrayContaining([expect.arrayContaining([expect.objectContaining({ color: Themes.mint.primaryText })])]));
});

test('a guest sees their rating but no blitz', async () => {
  mockGuest = true;
  mockUser = { ...mockUser, name: 'Guest', overallRating: '32' };
  await act(async () => { root = create(<TopBar />); });
  expect(texts()).toContain('Guest');
  expect(texts()).toContain('32');
  expect(texts()).not.toContain(1250);
  expect(root.root.findAllByProps({ accessibilityLabel: '1250 blitz' })).toHaveLength(0);
});
