import React, { act } from 'react';
import { create } from 'react-test-renderer';
import { UserProvider, useUser } from '../UserContext';
import { getCurrentUser } from '@/api/User';
import { uploadAvatar } from '@/api/Avatars';
import { updateLeaderboardName } from '@/api/LeaderboardName';
import { supabase } from '@/api/SupabaseClient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { guestProgressKey, recordGuestResult } from '@/utils/guestProgress';

jest.mock('@/api/User', () => ({ getCurrentUser: jest.fn() }));
jest.mock('@/api/Avatars', () => ({ uploadAvatar: jest.fn() }));
jest.mock('@/api/LeaderboardName', () => ({ updateLeaderboardName: jest.fn() }));
jest.mock('@/api/SupabaseClient', () => ({
  supabase: { auth: { onAuthStateChange: jest.fn() } },
  readStoredUserId: jest.fn(async () => null),
}));

let root, context, authChanged;
const user = (id, avatar = `${id}-photo`) => ({
  user_id: id, name: id, email: `${id}@example.com`, created_at: '2026-01-01',
  puzzles_completed: 0, rating: 0, avatar_url: avatar,
});
function Probe() { context = useUser(); return null; }
async function signIn(id) {
  getCurrentUser.mockResolvedValue(user(id));
  await act(async () => {
    authChanged('SIGNED_IN', { user: { id } });
    jest.runOnlyPendingTimers();
  });
}

beforeEach(async () => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  supabase.auth.onAuthStateChange.mockImplementation(callback => {
    authChanged = callback;
    return { data: { subscription: { unsubscribe: jest.fn() } } };
  });
  await act(async () => { root = create(<UserProvider><Probe /></UserProvider>); });
  await signIn('alice');
});

afterEach(async () => {
  await act(async () => { root.unmount(); });
  jest.useRealTimers();
  delete globalThis.IS_REACT_ACT_ENVIRONMENT;
});

test('updates the displayed photo only after the upload succeeds', async () => {
  let completeUpload;
  uploadAvatar.mockReturnValue(new Promise(resolve => { completeUpload = resolve; }));
  const saving = context.saveAvatar('photo', 'alice');
  expect(context.userData.avatarUrl).toBe('alice-photo');
  await act(async () => { completeUpload('new-photo'); await saving; });
  expect(context.userData.avatarUrl).toBe('new-photo');
});

test('does not let a stale profile response replace a newly saved photo', async () => {
  let completeLoad;
  getCurrentUser.mockReturnValue(new Promise(resolve => { completeLoad = resolve; }));
  const loading = context.loadUser();
  uploadAvatar.mockResolvedValue('new-photo');
  await act(async () => { await context.saveAvatar('photo', 'alice'); });
  await act(async () => { completeLoad(user('alice')); await loading; });
  expect(context.userData.avatarUrl).toBe('new-photo');
});

test('clears photos on sign-out and ignores an upload completing for the previous account', async () => {
  let completeUpload;
  uploadAvatar.mockReturnValue(new Promise(resolve => { completeUpload = resolve; }));
  const saving = context.saveAvatar('photo', 'alice');
  await act(async () => { authChanged('SIGNED_OUT', null); });
  expect(context.userData.avatarUrl).toBeNull();
  await signIn('bob');
  await act(async () => { completeUpload('alice-new-photo'); await saving; });
  expect(context.userData.userId).toBe('bob');
  expect(context.userData.avatarUrl).toBe('bob-photo');
});

test('retains the saved photo when a refresh cannot load photo metadata', async () => {
  getCurrentUser.mockResolvedValue({ ...user('alice'), avatar_url: undefined });
  await act(async () => { await context.loadUser(); });
  expect(context.userData.avatarUrl).toBe('alice-photo');
});

test('exposes auth state for navigation and clears it even before a pending profile load completes', async () => {
  expect(context.authReady).toBe(true);
  expect(context.authUserId).toBe('alice');
  let finish;
  getCurrentUser.mockReturnValue(new Promise(resolve => { finish = resolve; }));
  const pending = context.loadUser();
  await act(async () => { authChanged('SIGNED_OUT', null); });
  expect(context.authUserId).toBeNull();
  await act(async () => { finish(user('alice')); await pending; });
  expect(context.userData.userId).toBe('');
  await act(async () => { authChanged('INITIAL_SESSION', null); });
  expect(context.authReady).toBe(true);
});

test('loads the nickname separately and only changes it after persistence succeeds', async () => {
  getCurrentUser.mockResolvedValue({ ...user('alice'), leaderboard_name: 'Knight Owl' });
  await act(async () => { await context.loadUser(); });
  expect(context.userData.leaderboardName).toBe('Knight Owl');
  expect(context.userData.name).toBe('alice');
  updateLeaderboardName.mockRejectedValueOnce(new Error('offline'));
  await expect(context.saveLeaderboardName(null, 'alice')).rejects.toThrow('offline');
  expect(context.userData.leaderboardName).toBe('Knight Owl');
  updateLeaderboardName.mockResolvedValue(null);
  await act(async () => { await context.saveLeaderboardName(null, 'alice'); });
  expect(context.userData.leaderboardName).toBeNull();
  expect(context.userData.name).toBe('alice');
});

test('ignores stale profile loads and nickname saves for a previous account', async () => {
  let finishLoad;
  getCurrentUser.mockReturnValue(new Promise(resolve => { finishLoad = resolve; }));
  const loading = context.loadUser();
  updateLeaderboardName.mockResolvedValue('Knight Owl');
  await act(async () => { await context.saveLeaderboardName('Knight Owl', 'alice'); });
  await act(async () => { finishLoad(user('alice')); await loading; });
  expect(context.userData.leaderboardName).toBe('Knight Owl');
  let finishSave;
  updateLeaderboardName.mockReturnValue(new Promise(resolve => { finishSave = resolve; }));
  const saving = context.saveLeaderboardName('Alice New', 'alice');
  await signIn('bob');
  await act(async () => { finishSave('Alice New'); await saving; });
  expect(context.userData.userId).toBe('bob');
  expect(context.userData.leaderboardName).toBeNull();
});

test('a saved puzzle shows the new rating and count at once, and only for that player', async () => {
  const { announceCompletionSaved } = require('@/utils/pendingCompletion');
  await act(async () => {
    announceCompletionSaved({ userId: 'alice', rating: 1216, puzzlesCompleted: 4, themeRatings: {} });
  });
  expect(context.userData.overallRating).toBe('1216');
  expect(context.userData.totalPuzzlesSolved).toBe('4');
  expect(getCurrentUser).toHaveBeenCalledTimes(1);

  await act(async () => {
    announceCompletionSaved({ userId: 'bob', rating: 900, puzzlesCompleted: 9, themeRatings: {} });
  });
  expect(context.userData.overallRating).toBe('1216');
});

test('a profile load that started before the save cannot put the old rating back', async () => {
  const { announceCompletionSaved } = require('@/utils/pendingCompletion');
  let completeLoad;
  getCurrentUser.mockReturnValue(new Promise(resolve => { completeLoad = resolve; }));
  const loading = context.loadUser();
  await act(async () => {
    announceCompletionSaved({ userId: 'alice', rating: 1216, puzzlesCompleted: 4, themeRatings: {} });
  });
  await act(async () => { completeLoad(user('alice')); await loading; });
  expect(context.userData.overallRating).toBe('1216');
});

describe('offline at launch', () => {
  const { readStoredUserId } = jest.requireMock('@/api/SupabaseClient');
  const launch = async () => {
    await act(async () => {
      authChanged('INITIAL_SESSION', null);
      // The saved-session read resolves; an offline or signed-out launch schedules no profile load.
      await Promise.resolve();
      await Promise.resolve();
    });
  };

  test('a session saved on the device keeps the player signed in, marked offline', async () => {
    getCurrentUser.mockClear();
    readStoredUserId.mockResolvedValueOnce('alice');
    await launch();
    expect(context.authUserId).toBe('alice');
    expect(context.authOffline).toBe(true);
    expect(context.authReady).toBe(true);
    expect(getCurrentUser).not.toHaveBeenCalled();
  });

  test('with nothing saved the player is signed out', async () => {
    readStoredUserId.mockResolvedValueOnce(null);
    await launch();
    expect(context.authUserId).toBeNull();
    expect(context.authOffline).toBe(false);
  });

  test('when the saved session refreshes, offline ends and the profile loads', async () => {
    readStoredUserId.mockResolvedValueOnce('alice');
    await launch();
    getCurrentUser.mockClear();
    getCurrentUser.mockResolvedValue(user('alice'));
    await act(async () => {
      authChanged('TOKEN_REFRESHED', { user: { id: 'alice' } });
      jest.runOnlyPendingTimers();
    });
    expect(context.authUserId).toBe('alice');
    expect(context.authOffline).toBe(false);
    expect(getCurrentUser).toHaveBeenCalledTimes(1);
    expect(context.userData.name).toBe('alice');
  });

  test('a slow storage read cannot overrule a newer sign-in', async () => {
    let finishRead;
    readStoredUserId.mockReturnValueOnce(new Promise(resolve => { finishRead = resolve; }));
    await act(async () => { authChanged('INITIAL_SESSION', null); });
    getCurrentUser.mockResolvedValue(user('bob'));
    await act(async () => { authChanged('SIGNED_IN', { user: { id: 'bob' } }); jest.runOnlyPendingTimers(); });
    await act(async () => { finishRead('alice'); });
    expect(context.authUserId).toBe('bob');
    expect(context.authOffline).toBe(false);
  });
});

describe('guest (continue without an account)', () => {
  const signInAsGuest = async id => {
    getCurrentUser.mockClear();
    await act(async () => {
      authChanged('SIGNED_IN', { user: { id, is_anonymous: true } });
      jest.runOnlyPendingTimers();
    });
  };

  beforeEach(async () => {
    jest.useRealTimers();
    await AsyncStorage.clear();
    jest.useFakeTimers();
  });

  // Lets the device-storage reads (real promises behind the AsyncStorage mock) finish.
  const settle = () => act(async () => {
    jest.useRealTimers();
    await new Promise(resolve => setTimeout(resolve, 0));
    jest.useFakeTimers();
  });

  test('is called Guest, with the rating saved on this device, never asking the server', async () => {
    jest.useRealTimers();
    await recordGuestResult('anon-1', { puzzleRating: 1200, completed: true });
    jest.useFakeTimers();
    await signInAsGuest('anon-1');
    await settle();
    expect(context.authUserId).toBe('anon-1');
    expect(context.isGuest).toBe(true);
    expect(context.userData.name).toBe('Guest');
    expect(context.userData.totalPuzzlesSolved).toBe('1');
    expect(Number(context.userData.overallRating)).toBeGreaterThan(0);
    expect(getCurrentUser).not.toHaveBeenCalled();

    // A reload elsewhere (after a puzzle, or Try again) reads the device again, not the server.
    await act(async () => { await context.loadUser(); });
    expect(getCurrentUser).not.toHaveBeenCalled();
    expect(context.userData.name).toBe('Guest');
  });

  test('signing in to a real account starts fresh and deletes the guest progress', async () => {
    jest.useRealTimers();
    await recordGuestResult('anon-1', { puzzleRating: 1200, completed: true });
    jest.useFakeTimers();
    await signInAsGuest('anon-1');
    await signIn('bob');
    await settle();
    expect(context.isGuest).toBe(false);
    expect(getCurrentUser).toHaveBeenCalled();
    expect(context.userData.name).toBe('bob');
    jest.useRealTimers();
    expect(await AsyncStorage.getItem(guestProgressKey('anon-1'))).toBeNull();
    jest.useFakeTimers();
  });

  test('a guest signing out deletes their progress', async () => {
    jest.useRealTimers();
    await recordGuestResult('anon-1', { puzzleRating: 1200, completed: true });
    jest.useFakeTimers();
    await signInAsGuest('anon-1');
    await act(async () => { authChanged('SIGNED_OUT', null); });
    await settle();
    jest.useRealTimers();
    expect(await AsyncStorage.getItem(guestProgressKey('anon-1'))).toBeNull();
    jest.useFakeTimers();
  });

  test('an account signing out keeps nothing to delete and touches no guest data', async () => {
    jest.useRealTimers();
    await recordGuestResult('anon-2', { puzzleRating: 1200, completed: true });
    jest.useFakeTimers();
    await act(async () => { authChanged('SIGNED_OUT', null); });
    await settle();
    jest.useRealTimers();
    expect(await AsyncStorage.getItem(guestProgressKey('anon-2'))).not.toBeNull();
    jest.useFakeTimers();
  });
});
