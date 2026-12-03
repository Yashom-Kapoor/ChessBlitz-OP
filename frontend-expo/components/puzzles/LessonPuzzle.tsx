import { useHeaderHeight } from 'expo-router/react-navigation';
import { getPuzzleActionAvailability } from '@/components/puzzles/puzzleActions';
import React, { useRef, useState, useEffect, useLayoutEffect } from 'react';
import { useWindowDimensions, View, Text, StyleSheet, Pressable, Image, ImageBackground, Platform, TouchableOpacity } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import ChessboardDemo from '@/components/puzzles/ChessboardDemo';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { secondsToHMS } from '@/utils/Time';
import { fetchHint } from '@/api/GetHint';
import { detectMoveFromFEN, getTurnFromFEN } from '@/utils/Notation';
import { Chess } from 'chess.js';
import { useTheme } from '@/context/ThemeContext';
import backgroundImages, { BackgroundContext } from '@/context/Backgrounds';
import { BlurView } from 'expo-blur';
import PuzzleBar from '@/components/puzzles/PuzzleBar';
import GlobalStyle from '@/context/GlobalStyle';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import GlassBlurView from '@/components/GlassBlurView';
import { postCompletedPuzzle } from '@/api/PostCompleted';
import { trackCompletion } from '@/utils/pendingCompletion';
import { supabase } from '@/api/SupabaseClient';
import PuzzleDevHUD from '@/components/puzzles/PuzzleDevHUD';
import { opponentDelay, usePuzzleSettings } from '@/context/PuzzleSettingsContext';
import * as Haptics from 'expo-haptics';
import WrongMovePrompt from '@/components/puzzles/WrongMovePrompt';
import { useIsTablet } from '@/hooks/useIsTablet';

interface LessonPuzzleProps {
    page: number;
    pageForward: () => void;
    pageBack: () => void;
    puzzleId: string;
    puzzleTheme?: string;
    length: number;
    pagePrevPuzzle: boolean;
    pageNextPuzzle: boolean;
}

export default function LessonPuzzle({ length, page, pageBack, pageForward, pagePrevPuzzle, pageNextPuzzle, puzzleId, puzzleTheme }: LessonPuzzleProps) {
    const { theme } = useTheme();
    const { autoFlip, opponentSpeed, haptics } = usePuzzleSettings();
    const isTablet = useIsTablet();
    const windowSize = useWindowDimensions();
    const [layoutSize, setLayoutSize] = useState({ width: windowSize.width, height: windowSize.height });
    const headerHeight = useHeaderHeight();
    const hintTop = headerHeight + 12;
    const boardTop = hintTop + (isTablet ? 150 : 110);
    const boardSize = Math.floor(Math.max(8, Math.min(layoutSize.width, layoutSize.height - boardTop - (isTablet ? 240 : 210))) / 8) * 8;
    const [hint, setHint] = useState<string | null>(null);

    const hintHeight = useSharedValue(55);
    const hintWidth = useSharedValue(200);
    const hintOpacity = useSharedValue(1);
    const zIndex = useSharedValue(0);

    const hintAnimStyle = useAnimatedStyle(() => {
        return {
            maxHeight: withTiming(hintHeight.value, { duration: 500 }),
            maxWidth: withTiming(hintWidth.value, { duration: 500 }),
            opacity: withTiming(hintOpacity.value, { duration: 500 }),
            pointerEvents: 'none',
        };
    });

    const hintBubbleStyle = useAnimatedStyle(() => {
        return {
            opacity: withTiming(1 - hintOpacity.value, { duration: 500 }),
            pointerEvents: 'none',
        }
    })

    const bearHintStyle = useAnimatedStyle(() => {
        return {
            position: 'absolute',
            left: isTablet ? '2%' : 0,
            top: hintTop,
            width: isTablet ? 140 : 100,
            height: isTablet ? 140 : 100,
            zIndex: zIndex.value,
            shadowOpacity: 0.25,
            shadowColor: 'black',
            shadowRadius: 5,
            shadowOffset: { width: 0, height: 0 },
            marginTop: withTiming(zIndex.value / 2, { duration: 500 }),
        }
    });

    const [expanded, setExpanded] = useState<boolean>(false);
    const [isHintExpandable, setIsHintExpandable] = useState<boolean>(false);
    useEffect(() => {
        hintHeight.value = expanded ? 300 : (isTablet ? 55 : 45);
        hintWidth.value = (expanded || !isHintExpandable) ? (isTablet ? 500 : 300) : (isTablet ? 100 : 70);
        hintOpacity.value = (expanded || !isHintExpandable) ? 1 : 0;
        zIndex.value = expanded ? 100 : 0;
    }, [expanded, isHintExpandable]);

    const styles = GlobalStyle(theme, isTablet);

    const localStyles = StyleSheet.create({
        container: {
            flex: 1,
            justifyContent: 'flex-start',
            alignItems: 'center',
            backgroundColor: theme.background,
            paddingTop: boardTop,
            paddingBottom: 20,
        },
        boardWrapper: {
            position: 'relative',
        },
        hintContainer: {
            position: 'absolute',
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

        clockIcon: {
            marginRight: 5,
        },
    });

    const chessboardRef = useRef<any>(null); // Create a ref for LessonPuzzle, forwardRef
    const [chess] = useState<Chess>(new Chess);
    
    const [elapsedTime, setElapsedTime] = useState(0);
    const [hintsUsed, setHintsUsed] = useState(0);
    const [undosUsed, setUndosUsed] = useState(0);
    const [redosUsed, setRedosUsed] = useState(0);

    const [error, setError] = useState<string | null>(null);
    const [moveNumber, setMoveNumber] = useState(1);
    const [loadingHint, setLoadingHint] = useState(false); // Track whether the hint is loading
    const [puzzleLoaded, setPuzzleLoaded] = useState(false); // Track when the puzzle is loaded

    const [moves, setMoves] = useState<string[]>([]); // Store the moves
    const [lastFEN, setLastFEN] = useState<string | null>(null); // Store the last FEN
    const [turn, setTurn] = useState<string | null>(null); // Track the turn
    const [redoUnlocked, setRedoUnlocked] = useState<number | null>(1); // Track the redo max state
    const [puzzleCompleted, setPuzzleCompleted] = useState<boolean | null>(false); // Track puzzle completion stat
    const [pendingMove, setPendingMove] = useState(false);
    const [retryFen, setRetryFen] = useState<string | null>(null);
    const actionAvailability = getPuzzleActionAvailability({
        ready: Boolean(puzzleLoaded && lastFEN && turn && chessboardRef.current?.board),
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

    const handleGetHint = async () => {
        if (!actionAvailability.hint) return;
        if (!puzzleCompleted && !retryFen) {
            try {
                setHint(null);
                setIsHintExpandable(false);
                setExpanded(false);
                setLoadingHint(true); // Start loading
                const fetchedHint = await fetchHint(chessboardRef.current?.getPuzzle().puzzleid, 2 * moveNumber);
                setHint(fetchedHint);
                setHintsUsed(hintsUsed + 1); // Increment hints used
                setError(null);
            } catch (err) {
                setError((err as Error).message);
                setHint(null);
                setIsHintExpandable(false);
            } finally {
                setLoadingHint(false); // Stop loading
                setIsHintExpandable(true); // Only actual hints from API are expandable
                setExpanded(true);
            }
        }
    };

    // Timer logic
    useEffect(() => {
        if (!puzzleCompleted) {
            const interval = setInterval(() => {
                setElapsedTime((prev) => prev + 1);
            }, 1000);

            return () => clearInterval(interval);
        }
    }, [puzzleCompleted]);

    // Load puzzle and set moves
    const updateMoves = () => {
        if (chessboardRef.current) {
            const puzzle = chessboardRef.current.getPuzzle();
            if (puzzle) {
                setMoves(puzzle.moves.split(' ')); // Set the moves from the puzzle
                setLastFEN(puzzle.fen); // Set the last FEN
                setRetryFen(null);
                chess.load(puzzle.fen); // Load the FEN into the chess instance
                setTurn(getTurnFromFEN(puzzle.fen)); // Get the turn from the FEN
            }
        }
    };

    useEffect(() => {
        if (puzzleLoaded) {
            updateMoves();
        }
    }, [puzzleLoaded]);
    useEffect(() => {
        if (chessboardRef.current) {
            const puzzle = chessboardRef.current.getPuzzle();
            if (puzzle) {
                setPuzzleLoaded(true); // Signal that the puzzle is loaded
            }
        }
    }, [chessboardRef.current]);
    useEffect(() => {
        setRedoUnlocked(Math.max(moveNumber, redoUnlocked || 0))
    }, [moveNumber])

    const handleFirstMove = () => {
        if (chessboardRef.current) {
            const puzzle = chessboardRef.current.getPuzzle();
            if (puzzle) {
                chess.load(puzzle.fen);
                setLastFEN(puzzle.fen); // Set the last FEN
                chess.move({ from: moves[0].substring(0, 2), to: moves[0].substring(2, 4), promotion: moves[0].substring(4) }); // Make the first move
                setTimeout(async () => {
                    await chessboardRef.current?.board.move({ from: moves[0].substring(0, 2), to: moves[0].substring(2, 4), promotion: moves[0].substring(4) });
                }, opponentDelay(500, opponentSpeed)); // Short pause before the opponent's opening move
            }
        }
    };
    useEffect(() => {
        if (puzzleLoaded && chessboardRef.current && moves.length > 0) {
            handleFirstMove();
        }
    }, [moves]);

    const handleReset = () => {
        if (!actionAvailability.reset) return;
        if (chessboardRef.current) {
            chess.load(chessboardRef.current.getPuzzle().fen); // Reset the chess board to starting position
            chessboardRef.current.board.resetBoard(chessboardRef.current.getPuzzle().fen); // Call the reset method on the chessboard
            setMoveNumber(1); // Reset move number
            setPuzzleCompleted(false);
            setRedoUnlocked(1);
            setHint(null); // Reset hint
            setIsHintExpandable(false);
            setExpanded(false);
            setRetryFen(null);
            setLastFEN(chessboardRef.current.getPuzzle().fen); // Reset last FEN
            setElapsedTime(0); // Reset elapsed time
            setTurn(getTurnFromFEN(chessboardRef.current.getPuzzle().fen)); // Reset turn

            handleFirstMove(); // Make the first move
        }
    };
    const handleUndo = () => {
        if (!actionAvailability.undo) return;
        if (chessboardRef.current) {
            if (retryFen) {
                // Wrong moves only reach the displayed board; the engine is still at the valid position.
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
            chess.undo(); // Undo the last move
            if (getTurnFromFEN(chess.fen()) === turn) {
                chess.undo();
                setMoveNumber(moveNumber - 1);
            }
            setLastFEN(chess.fen());
            setHint(null);
            setIsHintExpandable(false);

            chessboardRef.current.board.resetBoard(chess.fen());
            setTurn(getTurnFromFEN(chessboardRef.current.getPuzzle().fen));
            setUndosUsed((count) => count + 1);

        }
    };
    const handleRedo = () => {
        if (!actionAvailability.redo || !chessboardRef.current?.board) return;
        const redoMove = moves[moveNumber * 2 - 1];
        if (!redoMove) return;

        setPendingMove(true);
        setTimeout(async () => {
            try {
                await chessboardRef.current?.board.move({ from: redoMove.substring(0, 2), to: redoMove.substring(2, 4), promotion: redoMove.substring(4) });
                setRedosUsed((count) => count + 1);
            } finally {
                setPendingMove(false);
            }
        }, 200);
    };



    const handleMove = ({ state }: { state: { fen: string } }) => {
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
            setHint(null);
            setIsHintExpandable(false);
            setExpanded(false);
            return;
        }

        if (haptics) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setRetryFen(null);
        chess.move({
            from: detectedMove.substring(0, 2),
            to: detectedMove.substring(2, 4),
            promotion: detectedMove.substring(4),
        });
        setHint(null);
        setIsHintExpandable(false);

        if (moveNumber >= moves.length / 2) {
            setHint('Congratulations! You completed the puzzle!');
            setExpanded(true);
            setRedoUnlocked(moveNumber + 1);
            setPuzzleCompleted(true);
            return;
        }

        setMoveNumber(moveNumber + 1);
        setHint('Great job! Keep going!');
        setExpanded(false);

        setTimeout(async () => {
            chess.move({
                from: moves[moveNumber * 2].substring(0, 2),
                to: moves[moveNumber * 2].substring(2, 4),
                promotion: moves[moveNumber * 2].substring(4),
            });
            await chessboardRef.current?.board.move({
                from: moves[moveNumber * 2].substring(0, 2),
                to: moves[moveNumber * 2].substring(2, 4),
                promotion: moves[moveNumber * 2].substring(4),
            });
        }, opponentDelay(700, opponentSpeed));
    };

    useEffect(() => {
        if (puzzleCompleted) {
            const submitCompletion = async () => {
                try {
                    const {
                        data: { user },
                    } = await supabase.auth.getUser();

                    const currentPuzzleId = chessboardRef.current?.getPuzzle()?.puzzleid;

                    if (!user?.id || !currentPuzzleId) {
                        return;
                    }

                    await postCompletedPuzzle({
                        studentid: user.id,
                        puzzleid: String(currentPuzzleId),
                        timeElapsed: elapsedTime,
                        hintsUsed: hintsUsed,
                        undosUsed: undosUsed,
                        redosUsed: redosUsed,
                        completed: true,
                    });
                } catch (error) {
                    console.error('Failed to submit puzzle completion:', error);
                }
            };
            trackCompletion(submitCompletion());
        }
    }, [puzzleCompleted]);

    return (
        <BackgroundContext theme={theme} style={localStyles.container} onLayout={({ nativeEvent }: { nativeEvent: { layout: { width: number; height: number } } }) => setLayoutSize(nativeEvent.layout)}>
            <PuzzleDevHUD bestMove={moves[2 * moveNumber - 1]} />

            <Animated.Image
                source={require('@/assets/images/hints/bear.png')}
                style={{ ...bearHintStyle }}
            />

            <View style={localStyles.boardWrapper}>
                {chessboardRef.current?.getPuzzle() ? (
                    <ChessboardDemo
                        puzzleId={puzzleId}
                        boardSize={boardSize}
                        playerBlack={autoFlip && chessboardRef.current?.getPuzzle()?.fen?.split(' ')[1] === 'w'}
                        ref={chessboardRef}
                        colors={{ black: theme.player2Square, white: theme.player1Square }}
                        isTablet={isTablet}
                        onMove={handleMove}
                        gestureEnabled={!pendingMove && !retryFen && Boolean(lastFEN && turn && getTurnFromFEN(lastFEN) !== turn)}
                        puzzleTheme={puzzleTheme}
                    />
                ) : (
                    <ChessboardDemo
                        puzzleId={puzzleId}
                        boardSize={boardSize}
                        playerBlack={false}
                        ref={chessboardRef}
                        colors={{ black: theme.player2Square, white: theme.player1Square }}
                        isTablet={isTablet}
                        gestureEnabled={false}
                        puzzleTheme={puzzleTheme}
                    />
                )}

                <WrongMovePrompt
                    visible={Boolean(retryFen)}
                    onTryAgain={handleUndo}
                    isTablet={isTablet}
                />
            </View>

            <Animated.View style={[localStyles.hintContainer]}>
                <Pressable onPress={() => {
                    if (puzzleCompleted) {
                        setExpanded(true); // Always expanded when puzzle completed
                    } else if (isHintExpandable) {
                        setExpanded(!expanded); // Toggle if hint is expandable
                    }
                }} style={{position: 'relative', flexShrink: 1 }}>
                    <GlassBlurView theme={theme} isTablet={isTablet} color={theme.hintBubble} glass={'clear'} interactive />
                    <Animated.View style={{ ...hintAnimStyle }}>
                        <Text style={{...styles.h4, color: theme.secondaryText, ...localStyles.hintSpeech }}>
                            {loadingHint ? 'Hmmm...' : (
                                error ? error : (
                                    hint ? hint : 'Need a hint?'
                                )
                            )}
                        </Text>
                    </Animated.View>
                    <Animated.Image
                        source={require('@/assets/images/hints/hint_expand.png')}
                        style={[{
                            position: 'absolute',
                            width: '100%',
                            height: '100%',
                            transform: [{ scale: 0.5 }],
                            tintColor: theme.secondaryText,
                        }, hintBubbleStyle]}
                        resizeMode="center"
                    />
                </Pressable>
            </Animated.View>

            <PuzzleBar raised onHint={handleGetHint} onUndo={handleUndo} onRedo={handleRedo} onReset={handleReset} available={actionAvailability} isTablet={isTablet} />

            <View style={{...styles.hStack, gap: isTablet ? 30 : 20, paddingHorizontal: isTablet ? 30 : 20, marginBottom: 0, marginTop: 0}}>
            
                <TouchableOpacity style={{flex: 1, opacity: page > 1 ? 1 : 0.4}} onPress={() => {
                        pageBack();
                    }}>
                    <GlassBlurView theme={theme} isTablet={isTablet} color={theme.primaryButton} glass={'clear'} />
                    <Text style={{...styles.h4, color: theme.primaryText, textAlign: 'center', padding: 15}}>
                        Previous
                    </Text>
                </TouchableOpacity>

                <TouchableOpacity style={{flex: 1, opacity: puzzleCompleted ? 1 : 0.4}} onPress={() => {
                        if (puzzleCompleted) {
                            pageForward();
                        }
                    }}>
                    <GlassBlurView theme={theme} isTablet={isTablet} color={theme.secondaryButton} glass={'clear'} />
                    <Text style={{...styles.h4, color: theme.secondaryText, textAlign: 'center', padding: 15}}>
                        {page < (length - 1) / 2 ? 'Next' : 'Complete'}
                    </Text>
                </TouchableOpacity>
            </View>

        </BackgroundContext>
    );
}
