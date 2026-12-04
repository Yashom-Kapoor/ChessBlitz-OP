/// <reference types="jest" />
import React, { act } from 'react';
import { create, ReactTestRenderer } from 'react-test-renderer';
import { Alert, Modal, Text, TextInput, TouchableOpacity } from 'react-native';
import { AuthRetryableFetchError } from '@supabase/supabase-js';
// The landing page is the sign-in screen.
import LogInScreen from '@/app/index';
import { checkConnection } from '@/utils/network';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }), Redirect: () => null }));
jest.mock('@/context/UserContext', () => ({ useUser: () => ({ authUserId: null }) }));
jest.mock('react-native-reanimated', () => ({ configureReanimatedLogger: jest.fn(), ReanimatedLogLevel: { warn: 1 } }));
jest.mock('@/assets/images/brand/chessblitz_logo.svg', () => () => null);
jest.mock('expo-router/react-navigation', () => ({ useHeaderHeight: () => 64 }));
jest.mock('@/api/SupabaseClient', () => ({ supabase: { auth: { signInWithPassword: jest.fn() } } }));
jest.mock('@/utils/network', () => ({ ...jest.requireActual('@/utils/network'), checkConnection: jest.fn() }));
jest.mock('@/components/ThemeBackground', () => ({ __esModule: true, default: ({ children }: any) => children, themeBackground: () => undefined }));
jest.mock('@/hooks/useIsTablet', () => ({ useIsTablet: () => false }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaProvider: require('react-native').View }));

const { supabase } = jest.requireMock('@/api/SupabaseClient');
let root: ReactTestRenderer;
const texts = () => root.root.findAllByType(Text).map(t => t.props.children);
const alertOpen = () => root.root.findByType(Modal).props.visible as boolean;
const press = async (label: string) => {
  const button = root.root.findAllByType(TouchableOpacity)
    .find(b => b.findAllByType(Text).some(t => t.props.children === label));
  if (!button) throw new Error(`No button "${label}"`);
  await act(async () => { await button.props.onPress(); });
};
const fillIn = async () => {
  const [email, password] = root.root.findAllByType(TextInput);
  await act(async () => {
    email.props.onChangeText('ada@example.com');
    password.props.onChangeText('secret');
  });
};

beforeEach(async () => {
  jest.clearAllMocks();
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  supabase.auth.signInWithPassword.mockResolvedValue({ data: { user: { id: 'ada' } }, error: null });
  await act(async () => { root = create(<LogInScreen />); });
  await fillIn();
});
afterEach(async () => { await act(async () => { root.unmount(); }); });

test('offline: shows the wifi-off alert and does not try to sign in', async () => {
  (checkConnection as jest.Mock).mockResolvedValue('offline');
  await press('Sign in');
  expect(alertOpen()).toBe(true);
  expect(texts()).toContain("You're offline");
  expect(root.root.findAllByProps({ testID: 'connection-icon-wifi-off' }).length).toBeGreaterThan(0);
  expect(supabase.auth.signInWithPassword).not.toHaveBeenCalled();
  expect(mockPush).not.toHaveBeenCalled();
});

test('Try again signs in once the connection is back', async () => {
  (checkConnection as jest.Mock).mockResolvedValueOnce('offline').mockResolvedValue('ok');
  await press('Sign in');
  await press('Try again');
  expect(alertOpen()).toBe(false);
  expect(supabase.auth.signInWithPassword).toHaveBeenCalledWith({ email: 'ada@example.com', password: 'secret' });
  expect(mockPush).toHaveBeenCalledWith('/(tabs)/home');
  // Straight in, with no "Success" pop-up to dismiss.
  expect(Alert.alert).not.toHaveBeenCalled();
});

test('server down: says ChessBlitz cannot be reached, and Cancel closes it', async () => {
  (checkConnection as jest.Mock).mockResolvedValue('server');
  await press('Sign in');
  expect(texts()).toContain("Can't reach ChessBlitz");
  await press('Cancel');
  expect(alertOpen()).toBe(false);
  expect(supabase.auth.signInWithPassword).not.toHaveBeenCalled();
});

test('a network failure from Supabase itself shows the offline alert, not a raw error', async () => {
  (checkConnection as jest.Mock).mockResolvedValue('ok');
  supabase.auth.signInWithPassword.mockResolvedValue({
    data: { user: null }, error: new AuthRetryableFetchError('Network request failed', 0),
  });
  await press('Sign in');
  expect(texts()).toContain("You're offline");
  expect(Alert.alert).not.toHaveBeenCalled();
  expect(mockPush).not.toHaveBeenCalled();
});

test('a wrong password is still an ordinary error', async () => {
  (checkConnection as jest.Mock).mockResolvedValue('ok');
  supabase.auth.signInWithPassword.mockResolvedValue({
    data: { user: null }, error: { name: 'AuthApiError', message: 'Invalid login credentials', status: 400 },
  });
  await press('Sign in');
  expect(alertOpen()).toBe(false);
  expect(Alert.alert).toHaveBeenCalledWith('Error', 'Invalid login credentials');
});
