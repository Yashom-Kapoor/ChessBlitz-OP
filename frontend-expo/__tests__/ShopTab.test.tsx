/// <reference types="jest" />
import React, { act } from 'react';
import { create, ReactTestRenderer } from 'react-test-renderer';
import { Text, TouchableOpacity } from 'react-native';
import ShopScreen from '@/app/(tabs)/shop';

const mockRouter = { push: jest.fn() };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter, useFocusEffect: jest.fn() }));
jest.mock('@/hooks/useIsTablet', () => ({ useIsTablet: () => false }));
jest.mock('@/api/HandleShop', () => ({ buyItem: jest.fn() }));
const mockUseShop = jest.fn();
jest.mock('@/context/ShopContext', () => ({ useShop: () => mockUseShop() }));
jest.mock('@/context/UserContext', () => ({ useUser: () => ({ isGuest: true }) }));
jest.mock('@/context/ThemeContext', () => ({ useTheme: () => ({ theme: require('@/constants/Themes').Themes.default }) }));
jest.mock('@/components/SelectionRing', () => () => null);
jest.mock('@/components/TabPage', () => ({ __esModule: true, default: ({ children }: any) => children }));
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null, Ionicons: () => null }));

test('a guest sees the locked shop with a way to create an account', async () => {
  let root!: ReactTestRenderer;
  await act(async () => { root = create(<ShopScreen />); });

  expect(root.root.findByProps({ testID: 'guest-locked' })).toBeTruthy();
  expect(root.root.findAllByType(Text).map(t => t.props.children))
    .toContain('Create an account to earn blitz and unlock themes.');
  // The shop itself never loads for a guest.
  expect(mockUseShop).not.toHaveBeenCalled();

  const signUp = root.root.findAllByType(TouchableOpacity)
    .find(b => b.findAllByType(Text).some(t => t.props.children === 'Create an account'));
  expect(signUp).toBeDefined();
  await act(async () => { signUp!.props.onPress(); });
  expect(mockRouter.push).toHaveBeenCalledWith('/auth/sign_up');
});
