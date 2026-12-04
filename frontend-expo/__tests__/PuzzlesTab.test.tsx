/// <reference types="jest" />
import React, { act } from 'react';
import { create, ReactTestRenderer } from 'react-test-renderer';
import { AccessibilityInfo, Pressable, Text, TouchableOpacity, View } from 'react-native';
import { Path } from 'react-native-svg';
import PuzzlesScreen from '@/app/(tabs)/puzzles';
import { RATED_BOARD_PIECES } from '@/constants/Colors';
import ThemePuzzleGrid from '@/components/puzzles/ThemePuzzleGrid';
import ThemeRatingsList, { LOCKED_DESATURATION } from '@/components/puzzles/ThemeRatingsList';
import { PuzzleBoardProvider, usePuzzleBoard } from '@/context/PuzzleBoardContext';
import { DEFAULT_UNLOCKED_THEMES, desaturate, PUZZLE_THEMES } from '@/constants/PuzzleThemes';
import { getMyRatings } from '@/api/Ratings';
import { advanceRatedBoard, claimBoardReward, openRatedBoard } from '@/api/BoardReward';
import { fetchRandomPuzzleSet } from '@/api/RandomPuzzleSet';

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => true) };
let mockParams: Record<string, string> = {};
let mockIsTablet = false;
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useGlobalSearchParams: () => mockParams,
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (callback: () => void) => require('react').useEffect(callback, [callback]),
}));
jest.mock('@/hooks/useIsTablet', () => ({ useIsTablet: () => mockIsTablet }));
jest.mock('@/api/Ratings', () => ({ ...jest.requireActual('@/api/Ratings'), getMyRatings: jest.fn() }));
jest.mock('@/api/SupabaseClient', () => ({ supabase: {} }));
jest.mock('@/api/BoardReward', () => ({ ...jest.requireActual('@/api/BoardReward'), advanceRatedBoard: jest.fn(), claimBoardReward: jest.fn(), openRatedBoard: jest.fn() }));
jest.mock('@/api/RandomPuzzleSet', () => ({ fetchRandomPuzzleSet: jest.fn() }));
const mockLoadShop = jest.fn(async () => {});
jest.mock('@/context/ShopContext', () => ({ useShop: () => ({ loadShop: mockLoadShop }) }));
let mockGuest = false;
jest.mock('@/context/UserContext', () => ({ useUser: () => ({ authUserId: 'anon', isGuest: mockGuest }) }));
jest.mock('@/constants/urls', () => ({ getApiUrl: jest.fn() }));
jest.mock('@/context/ThemeContext', () => ({ useTheme: () => ({ theme: require('@/constants/Themes').Themes.default }) }));
jest.mock('@/components/ThemeBackground', () => ({ __esModule: true, default: ({ children }: any) => children, themeBackground: () => undefined }));
jest.mock('@expo/vector-icons/FontAwesome6', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 34, left: 0, right: 0 }) }));
jest.mock('react-native-gesture-handler', () => ({ GestureHandlerRootView: require('react-native').View }));

let root: ReactTestRenderer;
let board: NonNullable<ReturnType<typeof usePuzzleBoard>>;
function Capture() { board = usePuzzleBoard()!; return null; }
const tab = () => <PuzzleBoardProvider isGuest={mockGuest}><Capture /><PuzzlesScreen /></PuzzleBoardProvider>;
const button = (label: string) => root.root.findAllByType(TouchableOpacity).find(b => b.props.accessibilityLabel === label);
const pieces = () => root.root.findAllByType((Pressable as any).type ?? Pressable);
const texts = () => root.root.findAllByType(Text).map(t => t.props.children);
const ratingRow = (label: string) => root.root.findAllByType(View).find(v => v.props.accessibilityLabel === label);
let draw = 0;
beforeEach(() => {
  jest.clearAllMocks();
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  mockParams = {};
  mockIsTablet = false;
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  mockGuest = false;
  draw = 0;
  (getMyRatings as jest.Mock).mockResolvedValue({ fork: 1432, pin: 0, backrankmate: 1234 });
  (claimBoardReward as jest.Mock).mockResolvedValue({ kind: 'blitz', amount: 1000 });
  (openRatedBoard as jest.Mock).mockImplementation(async () => {
    draw += 1;
    return { id: `board-${draw}`, useDraw: false, themes: DEFAULT_UNLOCKED_THEMES, completedIds: [],
      pieceThemes: PUZZLE_THEMES.slice(0, 9).map(theme => theme.key),
      puzzleIds: Array.from({ length: 9 }, (_, i) => `draw${draw}-${i}`) };
  });
});
afterEach(async () => { await act(async () => { root?.unmount(); }); });

test('the tab leads with the Rated Puzzles board drawn from every unlocked theme', async () => {
  await act(async () => { root = create(tab()); });
  expect(texts()).toEqual(expect.arrayContaining(['Puzzle Ratings']));
  // There's no page title or intro line in the content.
  expect(texts()).not.toContain('Rated Puzzles');
  expect(texts()).not.toContain('Practice Puzzle');
  expect(openRatedBoard).toHaveBeenCalledTimes(1);
  expect(openRatedBoard).toHaveBeenCalledWith(undefined, null);
  expect(root.root.findByType(ThemePuzzleGrid).props).toMatchObject({ colors: RATED_BOARD_PIECES, title: 'Rated' });
  expect(pieces()).toHaveLength(9);
  for (const [index, piece] of pieces().entries()) {
    await act(async () => { piece.props.onPress(); });
    expect(mockRouter.push).toHaveBeenLastCalledWith({ pathname: '/puzzles/demo_puzzle', params: {
      puzzle: `draw1-${index}`, boardSession: board.board!.id,
    } });
  }
});

test('returning to the tab keeps the same board instead of drawing a new one', async () => {
  await act(async () => { root = create(tab()); });
  await act(async () => { root.update(tab()); });
  expect(openRatedBoard).toHaveBeenCalledTimes(1);
});

test('solved pieces pop off and are disabled, and claiming 1000 blitz appears only after all nine', async () => {
  mockIsTablet = true;
  await act(async () => { root = create(tab()); });
  const first = board.board!;
  const fills = () => root.root.findByType(ThemePuzzleGrid).findAllByType(Path).map(path => path.props.fill);
  const checker = Array.from({ length: 9 }, (_, index) => RATED_BOARD_PIECES[(Math.floor(index / 3) + (index % 3)) % 2]);
  expect(fills()).toEqual(checker);
  await act(async () => { board.complete(first.id, first.puzzleIds[0]); });
  expect(fills()).toEqual(checker);
  expect(pieces()[0].props).toMatchObject({ disabled: true, accessibilityLabel: 'Rated puzzle 1 of 9, completed' });
  expect(pieces().filter(piece => piece.props.disabled)).toHaveLength(1);
  expect(root.root.findAllByType(Text).some(t => Array.isArray(t.props.children) && t.props.children.join('') === '1 / 9')).toBe(true);
  expect(button('Claim 1000 blitz')).toBeUndefined();
  await act(async () => { first.puzzleIds.slice(1).forEach(id => board.complete(first.id, id)); });
  expect(pieces().every(piece => piece.props.disabled)).toBe(true);
  expect(button('New board')).toBeUndefined();
  const claim = button('Claim 1000 blitz')!;
  expect(root.root.findAllByType(Text).some(t => [].concat(t.props.children).join('') === 'Claim 1000')).toBe(true);
  await act(async () => { claim.props.onPress(); });
  expect(claimBoardReward).toHaveBeenCalledTimes(1);
  expect(mockLoadShop).toHaveBeenCalledTimes(1);
  expect(claimBoardReward).toHaveBeenCalledWith(first.id, null);
  expect(pieces().every(piece => !piece.props.disabled)).toBe(true);
  expect(fills()).toEqual(checker);
  expect(button('Claim 1000 blitz')).toBeUndefined();
});

test('a failed claim shows a friendly message and keeps the claim button', async () => {
  await act(async () => { root = create(tab()); });
  const first = board.board!;
  await act(async () => { first.puzzleIds.forEach(id => board.complete(first.id, id)); });
  (claimBoardReward as jest.Mock).mockRejectedValueOnce(new Error('offline'));
  await act(async () => { button('Claim 1000 blitz')!.props.onPress(); });
  expect(texts()).toContain("Couldn't claim your blitz. Try again!");
  expect(mockLoadShop).not.toHaveBeenCalled();
  expect(button('Claim 1000 blitz')!.props.disabled).toBe(false);
  expect(openRatedBoard).toHaveBeenCalledTimes(1);
});

test('loading errors offer retry without showing selectable empty pieces', async () => {
  (openRatedBoard as jest.Mock).mockRejectedValueOnce(new Error('Server unavailable'));
  await act(async () => { root = create(tab()); });
  expect(pieces()).toHaveLength(0);
  expect(texts()).toContain('Server unavailable');
  await act(async () => { button('Retry loading puzzles')!.props.onPress(); });
  expect(pieces()).toHaveLength(9);
});

test('rating rows are pressable but go nowhere yet, keep zero ratings and do not invent missing scores', async () => {
  await act(async () => { root = create(tab()); });
  expect(ratingRow('Fork, rating 1432')).toBeDefined();
  expect(ratingRow('Pin, rating 0')).toBeDefined();
  expect(ratingRow('Back Rank, rating 1234')).toBeDefined();
  expect(ratingRow('Skewer, rating unavailable')).toBeDefined();
  expect(ratingRow('Coming Soon, locked')).toBeDefined();
  // Rows are buttons (they will open a theme page), but for now a press goes nowhere.
  for (const theme of PUZZLE_THEMES) {
    const row = root.root.findByProps({ testID: `theme-rating-${theme.key}` });
    await act(async () => { row.props.onPress(); });
  }
  expect(mockRouter.push).not.toHaveBeenCalled();
});

test('locked themes show a washed-out tint of their own color with a lock instead of a rating', async () => {
  await act(async () => {
    root = create(<ThemeRatingsList ratings={{ fork: 1432, pin: 900 }} isTablet={false} unlockedThemes={['fork']} />);
  });
  const fork = root.root.findByProps({ testID: 'theme-rating-fork' });
  const pin = root.root.findByProps({ testID: 'theme-rating-pin' });
  const skewer = root.root.findByProps({ testID: 'theme-rating-skewer' });
  const color = (node: typeof fork) => node.props.color;
  expect(fork.props.accessibilityLabel).toBe('Fork, rating 1432');
  expect(pin.props.accessibilityLabel).toBe('Pin, locked');
  expect(color(fork)).toBe(PUZZLE_THEMES[0].color);
  expect(color(pin)).toBe(desaturate(PUZZLE_THEMES[1].color, LOCKED_DESATURATION));
  // Each locked row keeps its own tint rather than one shared gray.
  expect(color(pin)).not.toBe(color(skewer));
  expect(pin.findAllByType(Text).map(t => t.props.children)).not.toContain(900);
});

test('coming back while a solved puzzle is still saving shows spinners until the new ratings arrive', async () => {
  const { trackCompletion } = require('@/utils/pendingCompletion');
  let finishSave!: () => void;
  trackCompletion(new Promise<void>(resolve => { finishSave = resolve; }));
  (getMyRatings as jest.Mock).mockResolvedValue({ fork: 1450, pin: 0, backrankmate: 1234 });
  await act(async () => { root = create(tab()); });
  expect(ratingRow('Fork, rating updating')).toBeDefined();
  expect(root.root.findAllByProps({ testID: 'theme-rating-fork-updating' }).length).toBeGreaterThan(0);
  expect(getMyRatings).not.toHaveBeenCalled();
  await act(async () => { finishSave(); });
  expect(ratingRow('Fork, rating 1450')).toBeDefined();
  expect(root.root.findAllByProps({ testID: 'theme-rating-fork-updating' })).toHaveLength(0);
});

test('an ordinary visit with nothing saving never shows rating spinners', async () => {
  await act(async () => { root = create(tab()); });
  expect(ratingRow('Fork, rating 1432')).toBeDefined();
  expect(root.root.findAllByProps({ testID: 'theme-rating-fork-updating' })).toHaveLength(0);
});

test('the real wheel waits for the ninth saved solve and continues with its saved prize', async () => {
  const ids = Array.from({ length: 9 }, (_, i) => `rated-${i}`);
  const active = { id: 'earned', useDraw: true, themes: ['fork', 'pin'], pieceThemes: [], completedIds: ids.slice(0, 8),
    puzzleIds: ids, prize: null, focusRequired: false, boostsRemaining: 0 };
  (openRatedBoard as jest.Mock).mockResolvedValue(active);
  await act(async () => { root = create(tab()); });
  await act(async () => { board.complete(active.id, ids[8]); });
  expect(texts()).toContain('Saving your final solve…');
  expect(texts()).not.toContain('Reward Wheel');
  expect(button('Claim 1000 blitz')).toBeUndefined();
  await act(async () => {
    board.confirmCompletion({ ...active, completedIds: ids, prize: { kind: 'blitz', amount: 500 } });
  });
  expect(texts()).not.toContain('500 Blitz');
  await act(async () => { await button('SPIN')!.props.onPress(); });
  expect(texts()).toContain('500 Blitz');
  expect(texts()).toContain('Added to your balance.');
  expect(claimBoardReward).not.toHaveBeenCalled();
  (advanceRatedBoard as jest.Mock).mockResolvedValue({ ...active, id: 'next', completedIds: [] });
  await act(async () => { await button('Collect')!.props.onPress(); });
  expect(advanceRatedBoard).toHaveBeenCalledWith('earned', undefined, null);
  expect(board.board?.id).toBe('next');
});

test('a saved focus spin asks for a tactic and lets the player retry a sparse choice', async () => {
  const receipt = { id: 'focus', useDraw: true, themes: DEFAULT_UNLOCKED_THEMES, pieceThemes: [], completedIds: [],
    puzzleIds: [], prize: { kind: 'theme_focus' }, focusRequired: true, boostsRemaining: 0 };
  (openRatedBoard as jest.Mock).mockResolvedValue(receipt);
  await act(async () => { root = create(tab()); });
  expect(texts()).not.toContain('Theme Focus');
  await act(async () => { await button('SPIN')!.props.onPress(); });
  expect(texts()).toContain('Theme Focus');
  expect(button('Collect')?.props.disabled).toBe(true);
  const select = (title: string) => root.root.findAllByType(TouchableOpacity).find(node =>
    node.props.accessibilityRole === 'radio' && node.findByType(Text).props.children === title)!;
  await act(async () => { select('Pin').props.onPress(); });
  (advanceRatedBoard as jest.Mock).mockRejectedValueOnce(new Error('Too few matching puzzles.'));
  await act(async () => { await button('Collect')!.props.onPress(); });
  expect(texts()).toContain('Too few matching puzzles.');
  await act(async () => { select('Fork').props.onPress(); });
  (advanceRatedBoard as jest.Mock).mockResolvedValue({
    ...receipt, id: 'fork-board', prize: null, themes: ['fork'], completedIds: [],
    puzzleIds: Array.from({ length: 9 }, (_, i) => `fork-${i}`),
  });
  await act(async () => { await button('Collect')!.props.onPress(); });
  expect(advanceRatedBoard).toHaveBeenLastCalledWith('focus', 'fork', null);
  expect(root.root.findByType(ThemePuzzleGrid).props.title).toBe('Fork');
});

test('a development preview can spin again and exit without affecting the account or board', async () => {
  await act(async () => { root = create(tab()); });
  const originalBoard = board.board;
  await act(async () => { button('Preview reward wheel')!.props.onPress(); });
  expect(texts()).toContain('Practice spin');
  expect(texts()).not.toContain('Sample reward');
  await act(async () => { await button('SPIN')!.props.onPress(); });
  expect(texts()).toContain('Sample reward');
  await act(async () => { await button('Spin again')!.props.onPress(); });
  await act(async () => { button('Back to puzzles')!.props.onPress(); });
  expect(board.board).toEqual(originalBoard);
  expect(mockLoadShop).not.toHaveBeenCalled();
  expect(advanceRatedBoard).not.toHaveBeenCalled();
  expect(claimBoardReward).not.toHaveBeenCalled();
});

test('the save hands back new ratings, so the spinners stop without waiting for the reload', async () => {
  const { announceCompletionSaved, trackCompletion } = require('@/utils/pendingCompletion');
  let finishSave!: () => void;
  trackCompletion(new Promise<void>(resolve => { finishSave = resolve; }));
  let finishReload!: (ratings: object) => void;
  (getMyRatings as jest.Mock).mockReturnValue(new Promise(resolve => { finishReload = resolve; }));
  await act(async () => { root = create(tab()); });
  expect(ratingRow('Fork, rating updating')).toBeDefined();
  await act(async () => {
    announceCompletionSaved({ userId: 'alice', rating: 1216, puzzlesCompleted: 4, themeRatings: { fork: 1450 } });
    finishSave();
  });
  // Shown from the save while the background reload is still out.
  expect(ratingRow('Fork, rating 1450')).toBeDefined();
  expect(root.root.findAllByProps({ testID: 'theme-rating-fork-updating' })).toHaveLength(0);
  expect(getMyRatings).toHaveBeenCalledTimes(1);
  await act(async () => { finishReload({ fork: 1450, pin: 0, backrankmate: 1234 }); });
  expect(ratingRow('Fork, rating 1450')).toBeDefined();
});

describe('as a guest', () => {
  beforeEach(async () => {
    mockGuest = true;
    await require('@react-native-async-storage/async-storage').clear();
  });

  test('a finished board moves on to the next one without paying blitz', async () => {
    await act(async () => { root = create(tab()); });
    const first = board.board!;
    await act(async () => { first.puzzleIds.forEach(id => board.complete(first.id, id)); });
    expect(button('Claim 1000 blitz')).toBeUndefined();
    expect(texts()).toContain('Next board');
    (fetchRandomPuzzleSet as jest.Mock).mockResolvedValue(
      Array.from({ length: 9 }, (_, i) => ({ id: `next-${i}`, theme: 'fork' })),
    );
    await act(async () => { await button('Next board')!.props.onPress(); });
    expect(claimBoardReward).not.toHaveBeenCalled();
    expect(mockLoadShop).not.toHaveBeenCalled();
    expect(fetchRandomPuzzleSet).toHaveBeenLastCalledWith(DEFAULT_UNLOCKED_THEMES, first.puzzleIds);
  });

  test('theme ratings come from this device, not the server', async () => {
    const { recordGuestResult } = require('@/utils/guestProgress');
    await recordGuestResult('anon', { puzzleRating: 1200, themes: 'fork', completed: true });
    await act(async () => { root = create(tab()); });
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
    expect(getMyRatings).not.toHaveBeenCalled();
    expect(ratingRow('Fork, rating 1024')).toBeDefined();
  });
});
