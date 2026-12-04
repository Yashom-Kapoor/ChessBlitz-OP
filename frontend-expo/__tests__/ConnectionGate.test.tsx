/// <reference types="jest" />
import React, { act } from 'react';
import { create, ReactTestRenderer } from 'react-test-renderer';
import { AppState, Modal, Text, TouchableOpacity } from 'react-native';
import ConnectionGate, { GATE_RECHECK_MS } from '@/components/ConnectionGate';
import { checkConnection, onConnectionRestored } from '@/utils/network';

let mockUser = { authUserId: 'ada' as string | null, authOffline: false, loadUser: jest.fn() };
const mockLoadShop = jest.fn();
jest.mock('@/context/UserContext', () => ({ useUser: () => mockUser }));
jest.mock('@/context/ShopContext', () => ({ useShop: () => ({ loadShop: mockLoadShop }) }));
jest.mock('@/api/SupabaseClient', () => ({ supabase: { auth: { getSession: jest.fn() } } }));
jest.mock('@/utils/network', () => ({ ...jest.requireActual('@/utils/network'), checkConnection: jest.fn() }));
jest.mock('@/hooks/useIsTablet', () => ({ useIsTablet: () => false }));

const { supabase } = jest.requireMock('@/api/SupabaseClient');
let root: ReactTestRenderer;
let foreground: ((state: string) => void) | null;
const alertOpen = () => root.root.findByType(Modal).props.visible as boolean;
const texts = () => root.root.findAllByType(Text).map(t => t.props.children);
const tryAgain = async () => {
  const button = root.root.findAllByType(TouchableOpacity)
    .find(b => b.findAllByType(Text).some(t => t.props.children === 'Try again'))!;
  await act(async () => { await button.props.onPress(); });
};
const mount = async () => { await act(async () => { root = create(<ConnectionGate />); }); };

beforeEach(() => {
  jest.clearAllMocks();
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  mockUser = { authUserId: 'ada', authOffline: false, loadUser: jest.fn() };
  foreground = null;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler: any) => {
    foreground = handler;
    return { remove: jest.fn() } as any;
  });
  supabase.auth.getSession.mockResolvedValue({ data: { session: { user: { id: 'ada' } } } });
});
afterEach(async () => { await act(async () => { root?.unmount(); }); });

test('stays out of the way when the connection is fine, reusing a recent check', async () => {
  (checkConnection as jest.Mock).mockResolvedValue('ok');
  await mount();
  expect(alertOpen()).toBe(false);
  expect(checkConnection).toHaveBeenCalledWith({ maxAgeMs: GATE_RECHECK_MS });
});

test('covers the app when the server is down, and Try again reloads once it is back', async () => {
  (checkConnection as jest.Mock).mockResolvedValue('server');
  await mount();
  expect(alertOpen()).toBe(true);
  expect(texts()).toContain("Can't reach ChessBlitz");
  // No way past it while nothing can load.
  expect(texts()).not.toContain('Cancel');

  const restored = jest.fn();
  const stopListening = onConnectionRestored(restored);
  (checkConnection as jest.Mock).mockResolvedValue('ok');
  await tryAgain();
  stopListening();
  expect(alertOpen()).toBe(false);
  expect(mockUser.loadUser).toHaveBeenCalled();
  expect(mockLoadShop).toHaveBeenCalled();
  // Screens that failed while it was down (the Home leaderboard) reload too.
  expect(restored).toHaveBeenCalledTimes(1);
});

test('checks again when the app comes back to the foreground', async () => {
  (checkConnection as jest.Mock).mockResolvedValue('ok');
  await mount();
  (checkConnection as jest.Mock).mockResolvedValue('offline');
  await act(async () => { foreground?.('active'); });
  expect(alertOpen()).toBe(true);
  expect(texts()).toContain("You're offline");
});

test('signed in offline from the saved session: offline alert at once, without probing', async () => {
  mockUser.authOffline = true;
  await mount();
  expect(alertOpen()).toBe(true);
  expect(checkConnection).not.toHaveBeenCalled();
});

test('Try again keeps the alert if the saved session still cannot refresh', async () => {
  mockUser.authOffline = true;
  await mount();
  (checkConnection as jest.Mock).mockResolvedValue('ok');
  supabase.auth.getSession.mockResolvedValue({ data: { session: null } });
  await tryAgain();
  expect(alertOpen()).toBe(true);
  expect(mockUser.loadUser).not.toHaveBeenCalled();
});
