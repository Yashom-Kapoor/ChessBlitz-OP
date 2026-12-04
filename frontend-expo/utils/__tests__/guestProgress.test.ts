/// <reference types="jest" />
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  clearGuestData, defaultGuestProgress, GUEST_START_RATING, GUEST_START_THEME_RATING, guestProgressKey,
  readGuestProgress, recordGuestLessons, recordGuestResult, updateElo,
} from '../guestProgress';
import { boardStorageKey } from '@/context/PuzzleBoardContext';

jest.mock('@/api/RandomPuzzleSet', () => ({ fetchRandomPuzzleSet: jest.fn() }));
jest.mock('@/api/BoardReward', () => ({ claimBoardReward: jest.fn() }));

beforeEach(async () => { await AsyncStorage.clear(); });

test('a new guest starts like a new account', async () => {
  const progress = await readGuestProgress('anon');
  expect(progress.rating).toBe(GUEST_START_RATING);
  expect(progress.puzzlesCompleted).toBe(0);
  expect(progress.themeRatings.fork).toBe(GUEST_START_THEME_RATING);
  expect(Object.keys(progress.themeRatings)).toHaveLength(10);
});

test('lesson progress is saved, only goes up, and survives puzzle saves', async () => {
  expect((await readGuestProgress('anon')).lessonsCompleted).toBe(0);
  const [, afterPuzzle] = await Promise.all([
    recordGuestLessons('anon', 3),
    recordGuestResult('anon', { puzzleRating: 1000, completed: true }),
  ]);
  expect(afterPuzzle.puzzlesCompleted).toBe(1);
  expect(await recordGuestLessons('anon', 1)).toBe(3);
  const progress = await readGuestProgress('anon');
  expect(progress.lessonsCompleted).toBe(3);
  expect(progress.puzzlesCompleted).toBe(1);
});

test('uses the same Elo maths as the server', () => {
  // update_elo(1000, 1200, 1) and update_elo(1500, 1500, 0) in new-backend/src/backend/app.py.
  expect(updateElo(1000, 1200, 1)).toBeCloseTo(1024.3119, 3);
  expect(updateElo(1500, 1500, 0)).toBe(1484);
});

test('a solve moves the overall rating, the count and each tagged theme', async () => {
  const saved = await recordGuestResult('anon', { puzzleRating: 1200, themes: 'fork backrankmate mateIn2', completed: true });
  const expected = Math.round(updateElo(GUEST_START_THEME_RATING, 1200, 1));
  expect(saved).toEqual({
    userId: 'anon',
    rating: Math.round(updateElo(GUEST_START_RATING, 1200, 1)),
    puzzlesCompleted: 1,
    // Case-insensitive match; mateIn2 has no rating of its own.
    themeRatings: { fork: expected, backRankMate: expected },
  });
  const progress = await readGuestProgress('anon');
  expect(progress.themeRatings.pin).toBe(GUEST_START_THEME_RATING);
  expect(progress.themeRatings.fork).toBe(expected);
});

test('themes may be a list', async () => {
  const saved = await recordGuestResult('anon', { puzzleRating: 1000, themes: ['pin'], completed: false });
  expect(Object.keys(saved.themeRatings)).toEqual(['pin']);
  expect(saved.themeRatings.pin).toBeLessThan(GUEST_START_THEME_RATING);
});

test('two results saved at once both count', async () => {
  await Promise.all([
    recordGuestResult('anon', { puzzleRating: 1000, completed: true }),
    recordGuestResult('anon', { puzzleRating: 1000, completed: true }),
  ]);
  expect((await readGuestProgress('anon')).puzzlesCompleted).toBe(2);
});

test('malformed saved data reads back as a fresh start', async () => {
  await AsyncStorage.setItem(guestProgressKey('anon'), '{not json');
  expect(await readGuestProgress('anon')).toEqual(defaultGuestProgress());
  await AsyncStorage.setItem(guestProgressKey('anon'), JSON.stringify({ rating: 'high', puzzlesCompleted: -3, themeRatings: { fork: 1300, pin: null } }));
  const progress = await readGuestProgress('anon');
  expect(progress.rating).toBe(GUEST_START_RATING);
  expect(progress.puzzlesCompleted).toBe(0);
  expect(progress.themeRatings.fork).toBe(1300);
  expect(progress.themeRatings.pin).toBe(GUEST_START_THEME_RATING);
});

test('clearing removes the progress and the Rated board, and only that guest\'s', async () => {
  await recordGuestResult('anon', { puzzleRating: 1000, completed: true });
  await recordGuestResult('other', { puzzleRating: 1000, completed: true });
  await AsyncStorage.setItem(boardStorageKey('anon'), '{}');
  await clearGuestData('anon');
  expect(await AsyncStorage.getItem(guestProgressKey('anon'))).toBeNull();
  expect(await AsyncStorage.getItem(boardStorageKey('anon'))).toBeNull();
  expect((await readGuestProgress('other')).puzzlesCompleted).toBe(1);
});
