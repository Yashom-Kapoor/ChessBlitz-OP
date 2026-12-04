/// <reference types="jest" />
import React, { act } from 'react';
import { create, ReactTestRenderer } from 'react-test-renderer';
import { Modal, Text, TouchableOpacity } from 'react-native';
import LandingScreen from '@/app/index';
import { checkConnection } from '@/utils/network';

const mockPush = jest.fn();
let mockAuthUserId: string | null = null;
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  Redirect: ({ href }: { href: string }) => require('react').createElement('redirect', { href }),
}));
jest.mock('@/context/UserContext', () => ({ useUser: () => ({ authUserId: mockAuthUserId }) }));
jest.mock('@/api/SupabaseClient', () => ({ supabase: { auth: { signInAnonymously: jest.fn() } } }));
jest.mock('@/utils/network', () => ({ ...jest.requireActual('@/utils/network'), checkConnection: jest.fn() }));
jest.mock('@/components/ThemeBackground', () => ({ __esModule: true, default: ({ children }: any) => children, themeBackground: () => undefined }));
jest.mock('@/hooks/useIsTablet', () => ({ useIsTablet: () => false }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaProvider: require('react-native').View }));
jest.mock('@/assets/images/brand/chessblitz_logo.svg', () => () => null);
jest.mock('expo-router/react-navigation', () => ({ useHeaderHeight: () => 64 }));
jest.mock('react-native-reanimated', () => ({ configureReanimatedLogger: jest.fn(), ReanimatedLogLevel: { warn: 1 } }));

const { supabase } = jest.requireMock('@/api/SupabaseClient');
let root: ReactTestRenderer;
const redirects = () => root.root.findAllByType('redirect' as any).map(r => r.props.href);
const guestButton = () => root.root.findAllByType(TouchableOpacity)
  .find(b => b.findAllByType(Text).some(t => t.props.children === 'Continue as guest'))!;

beforeEach(() => {
  jest.clearAllMocks();
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  mockAuthUserId = null;
  supabase.auth.signInAnonymously.mockResolvedValue({ error: null });
});
afterEach(async () => { await act(async () => { root?.unmount(); }); });

test('a player still signed in from last time goes straight to Home', async () => {
  mockAuthUserId = 'ada';
  await act(async () => { root = create(<LandingScreen />); });
  expect(redirects()).toEqual(['/(tabs)/home']);
});

test('signing in later from a screen on top does not redirect from here as well', async () => {
  await act(async () => { root = create(<LandingScreen />); });
  mockAuthUserId = 'ada';
  await act(async () => { root.update(<LandingScreen />); });
  expect(redirects()).toEqual([]);
});

test('continuing as a guest checks the connection first', async () => {
  (checkConnection as jest.Mock).mockResolvedValue('offline');
  await act(async () => { root = create(<LandingScreen />); });
  await act(async () => { guestButton().props.onPress(); });
  expect(root.root.findByType(Modal).props.visible).toBe(true);
  expect(supabase.auth.signInAnonymously).not.toHaveBeenCalled();

  (checkConnection as jest.Mock).mockResolvedValue('ok');
  await act(async () => { guestButton().props.onPress(); });
  expect(supabase.auth.signInAnonymously).toHaveBeenCalled();
  expect(mockPush).toHaveBeenCalledWith('/(tabs)/home');
});
