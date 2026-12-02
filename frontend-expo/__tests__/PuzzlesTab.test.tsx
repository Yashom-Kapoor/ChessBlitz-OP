/// <reference types="jest" />
import React, { act } from 'react';
import { create, ReactTestRenderer } from 'react-test-renderer';
import { AccessibilityInfo, Pressable, Text, TouchableOpacity, View } from 'react-native';
import { Path } from 'react-native-svg';
import PuzzlesScreen, { RATED_BOARD_COLOR, RATED_PUZZLES_SUBTITLE, RATED_PUZZLES_TITLE } from '@/app/(tabs)/puzzles';
import ThemePuzzleGrid from '@/components/puzzles/ThemePuzzleGrid';
import ThemeRatingsList, { LOCKED_DESATURATION } from '@/components/puzzles/ThemeRatingsList';
import { PuzzleBoardProvider, usePuzzleBoard } from '@/context/PuzzleBoardContext';
import { DEFAULT_UNLOCKED_THEMES, desaturate, PUZZLE_THEMES } from '@/constants/PuzzleThemes';
import { getMyRatings } from '@/api/Ratings';
import { advanceRatedBoard, claimBoardReward, openRatedBoard } from '@/api/BoardReward';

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
const mockLoadShop = jest.fn(async () => {});
jest.mock('@/context/ShopContext', () => ({ useShop: () => ({ loadShop: mockLoadShop }) }));
jest.mock('@/constants/urls', () => ({ getApiUrl: jest.fn() }));
jest.mock('@/context/ThemeContext', () => ({ useTheme: () => ({ theme: require('@/constants/Themes').Themes.default }) }));
jest.mock('@/context/Backgrounds', () => ({ BackgroundContext: ({ children }: any) => children }));
jest.mock('@expo/vector-icons/FontAwesome6', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 34, left: 0, right: 0 }) }));
jest.mock('react-native-gesture-handler', () => ({ GestureHandlerRootView: require('react-native').View }));

let root: ReactTestRenderer;
let board: NonNullable<ReturnType<typeof usePuzzleBoard>>;
function Capture() { board = usePuzzleBoard()!; return null; }
const tab = () => <PuzzleBoardProvider><Capture /><PuzzlesScreen /></PuzzleBoardProvider>;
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
  expect(texts()).toEqual(expect.arrayContaining([RATED_PUZZLES_TITLE, RATED_PUZZLES_SUBTITLE, 'Puzzle Ratings']));
  expect(texts()).not.toContain('Practice Puzzle');
  expect(openRatedBoard).toHaveBeenCalledTimes(1);
  expect(openRatedBoard).toHaveBeenCalledWith(undefined, null);
  expect(root.root.findByType(ThemePuzzleGrid).props).toMatchObject({ color: RATED_BOARD_COLOR, title: 'Rated' });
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

test('solved pieces are checked and disabled, and claiming 1000 blitz appears only after all nine', async () => {
  mockIsTablet = true;
  await act(async () => { root = create(tab()); });
  const first = board.board!;
  const fills = () => root.root.findByType(ThemePuzzleGrid).findAllByType(Path).map(path => path.props.fill);
  const colors = PUZZLE_THEMES.slice(0, 9).map(theme => theme.color);
  expect(fills()).toEqual(colors);
  await act(async () => { board.complete(first.id, first.puzzleIds[0]); });
  expect(fills()).toEqual(['none', ...colors.slice(1)]);
  expect(pieces()[0].props).toMatchObject({ disabled: true, accessibilityLabel: 'Rated puzzle 1 of 9, completed' });
  expect(texts().filter(t => t === '✓')).toHaveLength(1);
  expect(root.root.findAllByType(Text).some(t => Array.isArray(t.props.children) && t.props.children.join('') === '1 of 9 solved')).toBe(true);
  expect(button('Claim 1000 blitz')).toBeUndefined();
  await act(async () => { first.puzzleIds.slice(1).forEach(id => board.complete(first.id, id)); });
  expect(texts().filter(t => t === '✓')).toHaveLength(9);
  expect(fills()).toEqual(Array(9).fill('none'));
  expect(button('New board')).toBeUndefined();
  const claim = button('Claim 1000 blitz')!;
  expect(root.root.findAllByType(Text).some(t => Array.isArray(t.props.children) && t.props.children.join('') === 'Claim 1000')).toBe(true);
  await act(async () => { claim.props.onPress(); });
  expect(claimBoardReward).toHaveBeenCalledTimes(1);
  expect(mockLoadShop).toHaveBeenCalledTimes(1);
  expect(claimBoardReward).toHaveBeenCalledWith(first.id, null);
  expect(pieces().every(piece => !piece.props.disabled)).toBe(true);
  expect(fills()).toEqual(colors);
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

test('rating rows are display only, keep zero ratings and do not invent missing scores', async () => {
  await act(async () => { root = create(tab()); });
  expect(ratingRow('Fork, rating 1432')).toBeDefined();
  expect(ratingRow('Pin, rating 0')).toBeDefined();
  expect(ratingRow('Back Rank, rating 1234')).toBeDefined();
  expect(ratingRow('Skewer, rating unavailable')).toBeDefined();
  expect(ratingRow('Coming Soon, locked')).toBeDefined();
  // Only the board's pieces are tappable; no row opens a theme page.
  expect(root.root.findByType(ThemeRatingsList).findAllByType(TouchableOpacity)).toHaveLength(0);
  for (const theme of PUZZLE_THEMES) {
    const row = root.root.findByProps({ testID: `theme-rating-${theme.key}` });
    expect(row.props.onPress).toBeUndefined();
    expect(row.props.accessibilityRole).toBeUndefined();
  }
});

test('locked themes show a washed-out tint of their own color with a lock instead of a rating', async () => {
  await act(async () => {
    root = create(<ThemeRatingsList ratings={{ fork: 1432, pin: 900 }} isTablet={false} unlockedThemes={['fork']} />);
  });
  const fork = root.root.findByProps({ testID: 'theme-rating-fork' });
  const pin = root.root.findByProps({ testID: 'theme-rating-pin' });
  const skewer = root.root.findByProps({ testID: 'theme-rating-skewer' });
  const color = (node: typeof fork) => Object.assign({}, ...[node.props.style].flat(2)).backgroundColor;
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
  expect(texts()).toContain('500 Blitz');
  expect(texts()).toContain('Added to your balance.');
  expect(claimBoardReward).not.toHaveBeenCalled();
  (advanceRatedBoard as jest.Mock).mockResolvedValue({ ...active, id: 'next', completedIds: [] });
  await act(async () => { await button('Start next board')!.props.onPress(); });
  expect(advanceRatedBoard).toHaveBeenCalledWith('earned', undefined, null);
  expect(board.board?.id).toBe('next');
});

test('a saved focus spin asks for a tactic and lets the player retry a sparse choice', async () => {
  const receipt = { id: 'focus', useDraw: true, themes: DEFAULT_UNLOCKED_THEMES, pieceThemes: [], completedIds: [],
    puzzleIds: [], prize: { kind: 'theme_focus' }, focusRequired: true, boostsRemaining: 0 };
  (openRatedBoard as jest.Mock).mockResolvedValue(receipt);
  await act(async () => { root = create(tab()); });
  expect(texts()).toContain('Theme Focus');
  expect(button('Start next board')?.props.disabled).toBe(true);
  const select = (title: string) => root.root.findAllByType(TouchableOpacity).find(node =>
    node.props.accessibilityRole === 'radio' && node.findByType(Text).props.children === title)!;
  await act(async () => { select('Pin').props.onPress(); });
  (advanceRatedBoard as jest.Mock).mockRejectedValueOnce(new Error('Too few matching puzzles.'));
  await act(async () => { await button('Start next board')!.props.onPress(); });
  expect(texts()).toContain('Too few matching puzzles.');
  await act(async () => { select('Fork').props.onPress(); });
  (advanceRatedBoard as jest.Mock).mockResolvedValue({ ...receipt, id: 'fork-board', prize: null, themes: ['fork'] });
  await act(async () => { await button('Start next board')!.props.onPress(); });
  expect(advanceRatedBoard).toHaveBeenLastCalledWith('focus', 'fork', null);
  expect(root.root.findByType(ThemePuzzleGrid).props.title).toBe('Fork');
});

test('a development preview can spin again and exit without affecting the account or board', async () => {
  await act(async () => { root = create(tab()); });
  const originalBoard = board.board;
  await act(async () => { button('Preview reward wheel')!.props.onPress(); });
  expect(texts()).toContain('Practice spin');
  expect(texts()).toContain('Sample reward');
  await act(async () => { await button('Spin again')!.props.onPress(); });
  await act(async () => { button('Back to puzzles')!.props.onPress(); });
  expect(board.board).toEqual(originalBoard);
  expect(mockLoadShop).not.toHaveBeenCalled();
  expect(advanceRatedBoard).not.toHaveBeenCalled();
  expect(claimBoardReward).not.toHaveBeenCalled();
});
