/// <reference types="jest" />
import AsyncStorage from '@react-native-async-storage/async-storage';
import { postCompletedPuzzle } from '../PostCompleted';
import { onCompletionSaved } from '@/utils/pendingCompletion';
import { readGuestProgress } from '@/utils/guestProgress';

jest.mock('@/api/SupabaseClient', () => ({ supabase: { auth: { getSession: jest.fn() } } }));
jest.mock('@/constants/urls', () => ({ getApiUrl: () => 'http://api.test' }));
jest.mock('@/api/RandomPuzzleSet', () => ({ fetchRandomPuzzleSet: jest.fn() }));
jest.mock('@/api/BoardReward', () => ({ claimBoardReward: jest.fn() }));

const { supabase } = jest.requireMock('@/api/SupabaseClient');
const fetchMock = jest.fn();

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  globalThis.fetch = fetchMock as unknown as typeof fetch;
});

test('a guest result is saved on the device, never sent to the server', async () => {
  supabase.auth.getSession.mockResolvedValue({
    data: { session: { access_token: 't', user: { id: 'anon', is_anonymous: true } } },
  });
  const heard = jest.fn();
  const stop = onCompletionSaved(heard);
  await postCompletedPuzzle({ studentid: 'anon', puzzleid: 'p1', completed: true, puzzleRating: '1200', themes: 'fork' });
  stop();

  expect(fetchMock).not.toHaveBeenCalled();
  const progress = await readGuestProgress('anon');
  expect(progress.puzzlesCompleted).toBe(1);
  expect(heard).toHaveBeenCalledWith(expect.objectContaining({
    userId: 'anon', rating: progress.rating, puzzlesCompleted: 1, themeRatings: { fork: progress.themeRatings.fork },
  }));
});

test('an account result still goes to the server', async () => {
  supabase.auth.getSession.mockResolvedValue({
    data: { session: { access_token: 't', user: { id: 'ada', is_anonymous: false } } },
  });
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ rating: 1016, puzzles_completed: 3, theme_ratings: {} }) });
  await postCompletedPuzzle({ studentid: 'ada', puzzleid: 'p1', completed: true, puzzleRating: 1200 });
  expect(fetchMock).toHaveBeenCalledWith('http://api.test/puzzles/completed', expect.anything());
  expect(await AsyncStorage.getAllKeys()).toEqual([]);
});
