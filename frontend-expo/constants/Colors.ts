import type { Theme } from './Themes';

/**
 * Colours that are not part of a Shop theme. Theme colours live in `Themes.ts`; everything here
 * means the same thing in every theme (a medal, a mistake, the rated board), or only depends on
 * whether the theme is light or dark.
 */

export const WHITE = '#FFFFFF';
/** Drop shadows. */
export const SHADOW = '#000000';
/** Dims the screen behind a sheet or dialog. */
export const SCRIM = '#00000066';

/** Crown colours for the top three on the leaderboard. */
export const MEDAL = { gold: '#fcd217', silver: '#b3b2b1', bronze: '#7e5a05' } as const;

/** The classic green board, used when a board isn't given its own colours. */
export const BOARD = { white: '#ebecd0', black: '#739552' } as const;

/** The Rated Puzzles board and its buttons. Must be #RRGGBB (the grid tints it). */
export const RATED_BOARD_COLOR = '#4C6EF5';
/** A theme board whose puzzles are all solved. */
export const SUCCESS = '#217A45';

/** The landing, log in and sign up screens, which come before any theme is loaded. */
export const AUTH = {
    title: '#FCEC7A',
    button: '#DDFB7A',
    card: '#2E3040CC',
    cardBorder: '#FFFFFF22',
    required: '#FF5C5C',
    placeholder: '#E4E4EA',
    field: '#A3A5B0',
    /** The connection alert's card: the auth card without its transparency, over a dimmed backdrop. */
    alertCard: '#2E3040',
    backdrop: '#00000099',
} as const;

/** The "Try Again" button after a wrong move. */
export const RETRY_BUTTON = {
    gradient: ['#FF8585', '#F55C68'],
    edge: '#C43F50',
    rim: '#FFFFFF40',
    label: '#32151D',
} as const;

/** Colours that follow whether the theme is light or dark. */
export function modeColors(theme: Pick<Theme, 'dark'>) {
    const dark = theme.dark;
    return {
        /** Wrong-move text and icon. */
        danger: dark ? '#FF9292' : '#A82D39',
        dangerBorder: dark ? '#FF85854D' : '#B9384438',
        dangerWash: dark ? '#A52F4026' : '#FF777714',
        dangerMark: dark ? '#FF92921F' : '#B9384414',
        /** Thin dividers, such as under the top bar. */
        hairline: dark ? '#FFFFFF14' : '#00000014',
        /** Softens a theme's background picture. */
        veil: dark ? '#00000050' : '#FFFFFF50',
        /** The fade under a screen header. */
        headerFade: dark ? '#00000030' : '#FFFFFF30',
        /** The glow around the puzzle bar. */
        glow: dark ? '#00000080' : '#FFFFFF',
    };
}
