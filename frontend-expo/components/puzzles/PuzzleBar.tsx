import { useState } from 'react';
import PuzzleOptions from './PuzzleOptions';
import { PuzzleAction, PuzzleActionAvailability } from './puzzleActions';
import { useTheme } from '@/context/ThemeContext';
import { BottomBar, BottomBarItem } from '@/components/BottomBar';

/**
 * The puzzle screens' footer. It has the same look as the main tab bar (DESIGN.md → Layout →
 * Header and footer): a solid bar on the bottom edge with filled icons over short labels.
 * A disabled action grays out; the screen turns hint off once a move's hints run out.
 */
export default function PuzzleBar({ onHint, onUndo, onRedo, onReset, available, isTablet }: { onHint: () => void; onUndo: () => void; onRedo: () => void; onReset: () => void; available: PuzzleActionAvailability; isTablet: boolean }) {
    const { theme } = useTheme();
    const [optionsVisible, setOptionsVisible] = useState(false);
    const handlers = { hint: onHint, undo: onUndo, redo: onRedo, reset: onReset };
    const runAction = (action: PuzzleAction) => {
        if (!available[action]) return;
        handlers[action]();
    };
    const color = theme.primaryText;

    return (
        <>
            <BottomBar>
                <BottomBarItem icon="hint" label="hint" accessibilityLabel="Hint" color={color}
                    onPress={() => runAction('hint')} disabled={!available.hint} />
                <BottomBarItem icon="undo" label="undo" color={color} onPress={() => runAction('undo')} disabled={!available.undo} />
                <BottomBarItem icon="redo" label="redo" color={color} onPress={() => runAction('redo')} disabled={!available.redo} />
                <BottomBarItem icon="reset" label="reset" color={color} onPress={() => runAction('reset')} disabled={!available.reset} />
                <BottomBarItem icon="more" label="options" color={color} onPress={() => setOptionsVisible(true)} />
            </BottomBar>
            <PuzzleOptions visible={optionsVisible} onClose={() => setOptionsVisible(false)} isTablet={isTablet} />
        </>
    );
}
