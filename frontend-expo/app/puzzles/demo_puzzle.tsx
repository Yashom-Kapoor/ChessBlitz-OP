import { useHeaderHeight } from 'expo-router/react-navigation';
import { useBottomBarMetrics } from '@/components/BottomBar';
import { getPuzzleActionAvailability } from '@/components/puzzles/puzzleActions';
import React, { useEffect, useRef, useState } from 'react';
import { useWindowDimensions, View, Text, StyleSheet, Pressable, Image } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { usePuzzleBoard } from '@/context/PuzzleBoardContext';
import ChessboardDemo from '@/components/puzzles/ChessboardDemo';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { secondsToHMS } from '@/utils/Time';
import { getHintTiers } from '@/api/GetHintTiers';
import { getWrongMoveMessage, WRONG_MOVE_FALLBACK } from '@/api/WrongMove';
import {
    HintState,
    NO_HINTS_MESSAGE,
    NO_MORE_HINTS_MESSAGE,
    initialHintState,
    isExhausted,
    revealNext,
    revealedHints,
    withTiers,
} from '@/utils/hintTiers';
import { detectMoveFromFEN, getTurnFromFEN } from '@/utils/Notation';
import { Chess } from 'chess.js';
import { useTheme } from '@/context/ThemeContext';
import ThemeBackground from '@/components/ThemeBackground';
import PuzzleBar from '@/components/puzzles/PuzzleBar';
import GlobalStyle from '@/context/GlobalStyle';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import GlassBlurView from '@/components/GlassBlurView';
import { postCompletedPuzzle } from '@/api/PostCompleted';
import { trackCompletion } from '@/utils/pendingCompletion';
import { supabase } from '@/api/SupabaseClient';
import PuzzleDevHUD from '@/components/puzzles/PuzzleDevHUD';
import WrongMovePrompt from '@/components/puzzles/WrongMovePrompt';
import SolvedPrompt from '@/components/puzzles/SolvedPrompt';
import { opponentDelay, usePuzzleSettings } from '@/context/PuzzleSettingsContext';
import * as Haptics from 'expo-haptics';
import { useIsTablet } from '@/hooks/useIsTablet';

type PuzzleData = {
    fen: string;
    moves: string;
    puzzleid: string;
    rating?: number | string;
    themes?: string | string[];
};

type MoveNotation = {
    from: string;
    to: string;
    promotion?: string;
};

const splitMoves = (moves: string) => moves.trim().split(/\s+/).filter(Boolean);

const toMoveNotation = (move: string): MoveNotation => ({
    from: move.slice(0, 2),
    to: move.slice(2, 4),
    promotion: move.slice(4) || undefined,
});

export default function DemoPuzzle() {
    const { theme } = useTheme();
    const { autoFlip, opponentSpeed, haptics, showTimer } = usePuzzleSettings();
    const isTablet = useIsTablet();
    const windowSize = useWindowDimensions();
    const [layoutSize, setLayoutSize] = useState({ width: windowSize.width, height: windowSize.height });
    const headerHeight = useHeaderHeight();
    // Room under the board for the rating row and the action bar, measured from the bar itself.
    const bottomBar = useBottomBarMetrics();
    const hintTop = headerHeight + 12;
    const boardTop = hintTop + (isTablet ? 150 : 110);
    const boardSize = Math.floor(Math.max(8, Math.min(layoutSize.width, layoutSize.height - boardTop - bottomBar.height - (isTablet ? 90 : 85))) / 8) * 8;
    const styles = GlobalStyle(theme, isTablet);

    // Board pieces open their assigned ID; with no params the random loader still works.
    const { puzzle: puzzleParam, boardSession } = useLocalSearchParams();
    const requestedPuzzleId = typeof puzzleParam === 'string' ? puzzleParam : undefined;
    const puzzleBoard = usePuzzleBoard();
    const completeBoardPuzzle = puzzleBoard?.complete;
    const confirmBoardCompletion = puzzleBoard?.confirmCompletion;
    const undoBoardCompletion = puzzleBoard?.undoCompletion;
    const router = useRouter();

    const chessboardRef = useRef<any>(null);
    const [chess] = useState(() => new Chess());
    const [currentPuzzle, setCurrentPuzzle] = useState<PuzzleData | null>(null);
    const [puzzleReady, setPuzzleReady] = useState(false);
    const [moves, setMoves] = useState<string[]>([]);
    const [lastFEN, setLastFEN] = useState<string | null>(null);
    const [turn, setTurn] = useState<string | null>(null);
    const [moveNumber, setMoveNumber] = useState(1);
    const [redoUnlocked, setRedoUnlocked] = useState(1);
    const [puzzleCompleted, setPuzzleCompleted] = useState(false);
    const [elapsedTime, setElapsedTime] = useState(0);
    const [hintsUsed, setHintsUsed] = useState(0);
    const [undosUsed, setUndosUsed] = useState(0);
    const [redosUsed, setRedosUsed] = useState(0);
    // `hint` is the short message at the top of the bubble (wrong-move feedback, "Great job!", ...).
    // The tiered hints for the current move live in `hintState` and are listed under it.
    const [hint, setHint] = useState<string | null>(null);
    const [hintState, setHintState] = useState<HintState>(() => initialHintState(1));
    const [loadingHint, setLoadingHint] = useState(false);
    const [expanded, setExpanded] = useState(false);
    const [isHintExpandable, setIsHintExpandable] = useState(false);
    const [pendingMove, setPendingMove] = useState(false);
    const [retryFen, setRetryFen] = useState<string | null>(null);
    const actionAvailability = getPuzzleActionAvailability({
        ready: Boolean(puzzleReady && currentPuzzle !== null && lastFEN && turn && chessboardRef.current?.board),
        playerTurn: Boolean(lastFEN && turn && getTurnFromFEN(lastFEN) !== turn),
        retrying: Boolean(retryFen),
        completed: Boolean(puzzleCompleted),
        loadingHint,
        pendingMove,
        moveNumber,
        redoUnlocked: redoUnlocked ?? 1,
        hasProgress: chess.history().length > 1,
        hasRedoMove: Boolean(moves[moveNumber * 2 - 1]),
    });

    const hintHeight = useSharedValue(55);
    const hintWidth = useSharedValue(200);
    const hintOpacity = useSharedValue(1);
    const openingMovePlayedRef = useRef(false);
    const completionSubmittedRef = useRef(false);
    // Set once a board puzzle's piece is checked off, so Exit goes back to that board.
    const solvedOnBoardRef = useRef(false);
    const [showSolved, setShowSolved] = useState(false);
    // Hints belong to one player move. After a correct move, undo or redo, `moveNumber` changes and
    // the hints start again at tier 1 without needing an extra state update.
    const activeHints = hintState.moveIndex === moveNumber ? hintState : initialHintState(moveNumber);
    // Latest hint state, for async callbacks that finish after the player has moved on.
    const hintStateRef = useRef(activeHints);
    useEffect(() => {
        hintStateRef.current = activeHints;
    }, [activeHints]);
    // Bumped on every move, undo and reset so a slow /wrong-move reply can't land on a later position.
    const wrongMoveRequestRef = useRef(0);

    const hintAnimStyle = useAnimatedStyle(() => ({
        maxHeight: withTiming(hintHeight.value, { duration: 500 }),
        maxWidth: withTiming(hintWidth.value, { duration: 500 }),
        opacity: withTiming(hintOpacity.value, { duration: 500 }),
        pointerEvents: 'none',
    }));

    const hintBubbleStyle = useAnimatedStyle(() => ({
        opacity: withTiming(1 - hintOpacity.value, { duration: 500 }),
        pointerEvents: 'none',
    }));

    // The bear sits in one place: just above the board, its feet barely over the board's top edge.
    const bearSize = isTablet ? 140 : 100;

    const localStyles = StyleSheet.create({
        container: {
            flex: 1,
            justifyContent: 'flex-start',
            alignItems: 'center',
            backgroundColor: theme.background,
            paddingTop: boardTop,
        },
        boardWrapper: {
            position: 'relative',
        },
        bear: {
            position: 'absolute',
            left: isTablet ? '2%' : 0,
            top: boardTop - bearSize + 6,
            width: bearSize,
            height: bearSize,
            // Over the board's edge, under the speech bubble.
            zIndex: 1,
            shadowOpacity: 0.25,
            shadowColor: 'black',
            shadowRadius: 5,
            shadowOffset: { width: 0, height: 0 },
        },
        hintContainer: {
            position: 'absolute',
            zIndex: 2,
            flex: 1,
            left: isTablet ? '17%' : '20%',
            top: hintTop + (isTablet ? 35 : 25),
            flexDirection: 'row',
            marginBottom: isTablet ? 0 : 20,
            alignItems: 'flex-start',
            justifyContent: 'flex-start',
            maxHeight: '50%',
            maxWidth: '80%',
        },
        hintSpeech: {
            position: 'relative',
            padding: isTablet ? 13 : 10,
            paddingHorizontal: isTablet ? 22 : 18,
            textAlign: 'left',
            justifyContent: 'center',
            alignItems: 'center',
            userSelect: 'none',
            pointerEvents: 'none',
        },
        ratingContainer: {
            flex: 1,
            padding: 15,
            justifyContent: 'flex-start',
            alignItems: 'center',
            flexDirection: 'row',
            backgroundColor: theme.primaryButton,
            marginVertical: 10,
            marginRight: 20,
            borderRadius: isTablet ? 30 : 20,
            borderStartStartRadius: 0,
            borderBottomStartRadius: 0,
            boxShadow: `${isTablet ? ' -14 14' : '-7 7'} 0 ${theme.buttonShadow}`,
        },
        timeElapsed: {
            flex: 1,
            padding: 25,
            justifyContent: 'flex-end',
            alignItems: 'center',
            flexDirection: 'row',
        },
        clockIcon: {
            marginRight: 5,
        },
    });

    useEffect(() => {
        // Expanded height leaves room for several hint tiers stacked under each other.
        hintHeight.value = expanded ? (isTablet ? 520 : 420) : (isTablet ? 55 : 45);
        hintWidth.value = (expanded || !isHintExpandable) ? (isTablet ? 500 : 300) : (isTablet ? 100 : 70);
        hintOpacity.value = (expanded || !isHintExpandable) ? 1 : 0;
    }, [expanded, isHintExpandable, hintHeight, hintOpacity, hintWidth, isTablet]);

    useEffect(() => {
        if (!puzzleReady || puzzleCompleted) {
            return;
        }

        const interval = setInterval(() => {
            setElapsedTime((prev) => prev + 1);
        }, 1000);

        return () => clearInterval(interval);
    }, [puzzleReady, puzzleCompleted]);

    useEffect(() => {
        if (!puzzleCompleted || completionSubmittedRef.current || !currentPuzzle) {
            return;
        }

        completionSubmittedRef.current = true;

        const boardId = typeof boardSession === 'string' && requestedPuzzleId === currentPuzzle.puzzleid ? boardSession : undefined;
        const submitCompletion = async () => {
            try {
                // The stored session is enough here; getUser() would add a network round trip.
                const {
                    data: { session },
                } = await supabase.auth.getSession();
                const userId = session?.user?.id;

                if (!userId) {
                    return;
                }

                const saved = await postCompletedPuzzle({
                    studentid: userId,
                    boardId,
                    puzzleid: String(currentPuzzle.puzzleid),
                    timeElapsed: elapsedTime,
                    hintsUsed,
                    undosUsed,
                    redosUsed,
                    completed: true,
                    puzzleRating: currentPuzzle.rating,
                    themes: currentPuzzle.themes,
                });
                if (saved?.board) confirmBoardCompletion?.(saved.board);
            } catch (submitError) {
                if (boardId) undoBoardCompletion?.(boardId, currentPuzzle.puzzleid);
                console.error('Failed to submit puzzle completion:', submitError);
            }
        };

        // Track the whole save (user lookup included) before leaving, so the Puzzles tab's reload waits for it.
        trackCompletion(submitCompletion());
        // Board checkmarks don't depend on the separate rating/statistics request finishing.
        // The player stays here to see the solved prompt; Exit takes them back.
        if (typeof boardSession === 'string' && requestedPuzzleId === currentPuzzle.puzzleid &&
            completeBoardPuzzle?.(boardSession, currentPuzzle.puzzleid)) {
            solvedOnBoardRef.current = true;
        }
    }, [currentPuzzle, elapsedTime, hintsUsed, puzzleCompleted, redosUsed, undosUsed,
        completeBoardPuzzle, confirmBoardCompletion, undoBoardCompletion, requestedPuzzleId, boardSession]);

    // Let the last move and the congratulations land before the prompt comes up.
    useEffect(() => {
        if (!puzzleCompleted) {
            setShowSolved(false);
            return;
        }
        const timer = setTimeout(() => setShowSolved(true), 700);
        return () => clearTimeout(timer);
    }, [puzzleCompleted]);

    const exitSolved = () => {
        if (solvedOnBoardRef.current) router.dismissTo('/(tabs)/puzzles');
        else router.back();
    };


    const initializePuzzle = (puzzle: PuzzleData) => {
        const nextMoves = splitMoves(puzzle.moves);

        setCurrentPuzzle(puzzle);
        setMoves(nextMoves);
        setLastFEN(puzzle.fen);
        setTurn(getTurnFromFEN(puzzle.fen));
        setMoveNumber(1);
        setRedoUnlocked(1);
        setPuzzleCompleted(false);
        setHint(null);
        setHintState(initialHintState(1));
        setLoadingHint(false);
        setExpanded(false);
        setIsHintExpandable(false);
        setRetryFen(null);
        setElapsedTime(0);
        setPuzzleReady(true);
        wrongMoveRequestRef.current += 1;

        openingMovePlayedRef.current = false;
        completionSubmittedRef.current = false;

        chess.load(puzzle.fen);

        if (nextMoves.length > 0) {
            const openingMove = toMoveNotation(nextMoves[0]);
            openingMovePlayedRef.current = true;
            chess.move(openingMove);

            setTimeout(async () => {
                await chessboardRef.current?.board.move(openingMove);
            }, opponentDelay(500, opponentSpeed));
        }
    };

    // Each tap reveals the next tier for the current move. Tiers are loaded on the first tap.
    const handleGetHint = async () => {
        if (!actionAvailability.hint || !currentPuzzle) {
            return;
        }

        const forMove = activeHints.moveIndex;
        let state = activeHints;

        if (state.tiers === null) {
            setLoadingHint(true);
            setIsHintExpandable(false);
            setExpanded(false);

            let tiers: string[] | null = null;
            try {
                tiers = await getHintTiers(currentPuzzle.puzzleid, forMove);
            } catch (err) {
                console.warn('Hint lookup failed:', err);
            } finally {
                setLoadingHint(false);
            }

            // The player moved, undid or reset while we were loading: drop this result.
            if (hintStateRef.current.moveIndex !== forMove) {
                return;
            }

            if (tiers === null) {
                // Leave tiers unloaded so the next tap tries again.
                setHint("Couldn't get a hint right now. Try again in a moment.");
                setIsHintExpandable(true);
                setExpanded(true);
                return;
            }

            state = withTiers(hintStateRef.current, tiers);
        }

        const next = revealNext(state);
        setHintState(next);

        if (next.revealed > state.revealed) {
            setHint(null);
            setHintsUsed((count) => count + 1);
        } else {
            setHint(next.tiers && next.tiers.length > 0 ? NO_MORE_HINTS_MESSAGE : NO_HINTS_MESSAGE);
        }

        setIsHintExpandable(true);
        setExpanded(true);
    };

    const resetToStart = () => {
        if (!actionAvailability.reset) return;
        if (!currentPuzzle || !chessboardRef.current?.board) {
            return;
        }

        chess.load(currentPuzzle.fen);
        chessboardRef.current.board.resetBoard(currentPuzzle.fen);

        setMoveNumber(1);
        setRedoUnlocked(1);
        setPuzzleCompleted(false);
        setHint(null);
        setHintState(initialHintState(1));
        setIsHintExpandable(false);
        setExpanded(false);
        setRetryFen(null);
        setLastFEN(currentPuzzle.fen);
        wrongMoveRequestRef.current += 1;
        setElapsedTime(0);
        setTurn(getTurnFromFEN(currentPuzzle.fen));

        openingMovePlayedRef.current = false;
        // A solve already counted stays counted: replaying never posts the rating or checks the piece twice.

        if (moves.length > 0) {
            const openingMove = toMoveNotation(moves[0]);
            openingMovePlayedRef.current = true;
            chess.move(openingMove);

            setTimeout(async () => {
                await chessboardRef.current?.board.move(openingMove);
            }, opponentDelay(500, opponentSpeed));
        }
    };

    const handleUndo = () => {
        if (!actionAvailability.undo) return;
        if (!currentPuzzle || !chessboardRef.current?.board) {
            return;
        }

        // Drop a slow /wrong-move reply so it cannot land after this undo.
        wrongMoveRequestRef.current += 1;

        if (retryFen) {
            // Wrong moves only reach the displayed board; preserve the engine's undo history.
            chessboardRef.current.board.resetBoard(chess.fen());
            setLastFEN(chess.fen());
            setRetryFen(null);
            setHint(null);
            setIsHintExpandable(false);
            setExpanded(false);
            setUndosUsed((count) => count + 1);
            return;
        }

        setPuzzleCompleted(false);
        chess.undo();

        if (getTurnFromFEN(chess.fen()) === turn) {
            chess.undo();
            setMoveNumber((current) => Math.max(1, current - 1));
        }

        setLastFEN(chess.fen());
        setHint(null);
        setIsHintExpandable(false);
        setExpanded(false);

        chessboardRef.current.board.resetBoard(chess.fen());
        setTurn(getTurnFromFEN(currentPuzzle.fen));
        setUndosUsed((count) => count + 1);
    };

    const handleRedo = () => {
        if (!actionAvailability.redo || !chessboardRef.current?.board) return;
        const redoMove = moves[moveNumber * 2 - 1];
        if (!redoMove) return;

        setPendingMove(true);
        setTimeout(async () => {
            try {
                await chessboardRef.current?.board.move(toMoveNotation(redoMove));
                setRedosUsed((count) => count + 1);
            } finally {
                setPendingMove(false);
            }
        }, 200);
    };

    // A wrong move: ask /wrong-move (Ticket 5, mocked for now) what kind of mistake it was, show a
    // short message, and put the piece back so the player can try again. Earlier hints stay listed.
    const handleWrongMove = (previousFen: string, playedMove: string | null) => {
        const requestId = ++wrongMoveRequestRef.current;

        setHint('Hmmm...');
        setIsHintExpandable(false);
        setExpanded(false);

        setTimeout(() => {
            if (requestId !== wrongMoveRequestRef.current) {
                return;
            }
            chessboardRef.current?.board?.resetBoard(previousFen);
            setLastFEN(previousFen);
        }, 600);

        const showMessage = (message: string) => {
            if (requestId !== wrongMoveRequestRef.current) {
                return;
            }
            setHint(message);
            setIsHintExpandable(true);
            setExpanded(true);
        };

        if (!currentPuzzle || !playedMove) {
            showMessage(WRONG_MOVE_FALLBACK);
            return;
        }

        void getWrongMoveMessage({
            puzzleId: currentPuzzle.puzzleid,
            moveIndex: moveNumber,
            move: playedMove,
        }).then(showMessage);
    };

    const handleMove = ({ state }: { state: { fen: string } }) => {
        if (!turn) {
            return;
        }

        const previousFen = lastFEN;
        setLastFEN(state.fen);

        if (!previousFen || getTurnFromFEN(state.fen) !== turn) {
            return;
        }

        const detectedMove = detectMoveFromFEN(previousFen, state.fen);
        const expectedMove = moves[moveNumber * 2 - 1];

        if (!detectedMove || detectedMove !== expectedMove) {
            if (haptics) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            setRetryFen(previousFen);
            handleWrongMove(previousFen, detectedMove);
            return;
        }

        if (haptics) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setRedoUnlocked((current) => Math.max(current, moveNumber + 1));
        setRetryFen(null);
        wrongMoveRequestRef.current += 1;
        chess.move(toMoveNotation(detectedMove));
        // Clear this move's hints, including after the last move of the puzzle.
        setHintState(initialHintState(moveNumber + 1));
        setHint(null);
        setIsHintExpandable(false);
        setExpanded(false);

        const followUpMove = moves[moveNumber * 2];
        if (moveNumber >= moves.length / 2 || !followUpMove) {
            setHint('Congratulations! You completed the puzzle!');
            setIsHintExpandable(false);
            setExpanded(true);
            setRedoUnlocked(moveNumber + 1);
            setPuzzleCompleted(true);
            return;
        }

        setMoveNumber((current) => current + 1);
        setHint('Great job! Keep going!');
        setIsHintExpandable(false);
        setExpanded(false);

        const followUpNotation = toMoveNotation(followUpMove);
        setTimeout(async () => {
            chess.move(followUpNotation);
            await chessboardRef.current?.board.move(followUpNotation);
        }, opponentDelay(700, opponentSpeed));
    };

    const gestureEnabled = Boolean(puzzleReady && !pendingMove && !retryFen && lastFEN && turn && getTurnFromFEN(lastFEN) !== turn);
    const bestMoveLabel = moves[2 * moveNumber - 1] ?? '...';
    const ratingLabel = currentPuzzle?.rating ?? '1000';
    // The message (if any) first, then every tier revealed so far for this move.
    const bubbleText = loadingHint
        ? 'Hmmm...'
        : [hint, ...revealedHints(activeHints)].filter(Boolean).join('\n\n') || 'Need a hint?';

    return (
        <ThemeBackground style={localStyles.container} onLayout={({ nativeEvent }: { nativeEvent: { layout: { width: number; height: number } } }) => setLayoutSize(nativeEvent.layout)}>
            <PuzzleDevHUD puzzleId={currentPuzzle?.puzzleid} bestMove={bestMoveLabel} />

            <Image source={require('@/assets/images/hints/bear.png')} style={localStyles.bear} />

            <View style={localStyles.boardWrapper}>
                <ChessboardDemo
                    boardSize={boardSize}
                    playerBlack={autoFlip && currentPuzzle?.fen?.split(' ')[1] === 'w'}
                    ref={chessboardRef}
                    colors={{ black: theme.player2Square, white: theme.player1Square }}
                    isTablet={isTablet}
                    puzzleId={requestedPuzzleId}
                    onPuzzleLoaded={initializePuzzle}
                    onMove={handleMove}
                    gestureEnabled={gestureEnabled}
                />
                <WrongMovePrompt visible={Boolean(retryFen)} onTryAgain={handleUndo} isTablet={isTablet} />
                <SolvedPrompt visible={showSolved} onRestart={resetToStart} onExit={exitSolved} isTablet={isTablet} />
            </View>

            <Animated.View style={localStyles.hintContainer}>
                <Pressable
                    onPress={() => {
                        if (puzzleCompleted) {
                            setExpanded(true);
                        } else if (isHintExpandable) {
                            setExpanded((current) => !current);
                        }
                    }}
                    style={{ position: 'relative', flexShrink: 1 }}
                >
                    <GlassBlurView theme={theme} isTablet={isTablet} color={theme.hintBubble} glass="clear" interactive />
                    <Animated.View style={hintAnimStyle}>
                        <Text style={{ ...styles.h4, color: theme.secondaryText, ...localStyles.hintSpeech }}>
                            {bubbleText}
                        </Text>
                    </Animated.View>
                    <Animated.Image
                        source={require('@/assets/images/hints/hint_expand.png')}
                        style={[
                            {
                                position: 'absolute',
                                width: '100%',
                                height: '100%',
                                transform: [{ scale: 0.5 }],
                                tintColor: theme.secondaryText,
                            },
                            hintBubbleStyle,
                        ]}
                        resizeMode="center"
                    />
                </Pressable>
            </Animated.View>

            <View style={[styles.hStack, { marginTop: 10, marginBottom: 0 }]}>
                <View style={localStyles.ratingContainer}>
                    <IconSymbol size={isTablet ? 45 : 30} style={{ marginHorizontal: 5 }} name="puzzlepiece.extension.fill" color={theme.primaryText} />
                    <Text style={[styles.subtitle, { marginLeft: isTablet ? 5 : 0, color: theme.primaryText }]}> 
                        {ratingLabel}
                    </Text>
                    <IconSymbol size={isTablet ? 40 : 32} style={{ marginLeft: 'auto' }} name="chevron.up.circle.fill" color={theme.primaryText} />
                </View>

                {showTimer && <View style={localStyles.timeElapsed}>
                    <IconSymbol style={localStyles.clockIcon} size={isTablet ? 40 : 32} name="clock" color={theme.primaryText} />
                    <Text style={[styles.h2, { textAlign: 'right', color: theme.primaryText }]}>
                        {secondsToHMS(elapsedTime)}
                    </Text>
                </View>}
            </View>

            {/* The action bar is the screen's footer, so a spacer pushes it onto the bottom edge. */}
            <View style={{ flex: 1 }} />
            {/* Out of hints for this move: the hint button grays out until the next move. */}
            <PuzzleBar onHint={handleGetHint} onUndo={handleUndo} onRedo={handleRedo} onReset={resetToStart}
                available={{ ...actionAvailability, hint: actionAvailability.hint && !isExhausted(activeHints) }} isTablet={isTablet} />
        </ThemeBackground>
    );
}
