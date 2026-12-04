import { getApiUrl } from "@/constants/urls";
import { supabase } from "@/api/SupabaseClient";
import { announceCompletionSaved, trackCompletion } from "@/utils/pendingCompletion";
import { recordGuestResult } from "@/utils/guestProgress";
import type { RatedBoard } from "./BoardReward";

type SavedAttempt = { board?: RatedBoard } | null;

export interface CompletedPuzzleData {
    studentid: string;
    boardId?: string;
    puzzleid: string;
    completed: boolean;
    timeElapsed?: number; // seconds
    hintsUsed?: number;
    undosUsed?: number;
    redosUsed?: number;
    /** The puzzle's own rating and theme tags. A guest's rating is worked out from these on the device. */
    puzzleRating?: number | string;
    themes?: unknown;
}

/** Saves a result. Screens that reload rating or coins wait for it via `waitForPendingCompletion`. */
export function postCompletedPuzzle(data: CompletedPuzzleData): Promise<SavedAttempt> {
    const save = sendCompletedPuzzle(data);
    trackCompletion(save);
    return save;
}

async function sendCompletedPuzzle(data: CompletedPuzzleData): Promise<SavedAttempt> {
    try {
        const payload = {
            studentid: data.studentid,
            ...(data.boardId ? { board_id: data.boardId } : {}),
            puzzleid: data.puzzleid,
            completed: data.completed,
            ...(data.timeElapsed !== undefined ? { time_elapsed: data.timeElapsed } : {}),
            ...(data.hintsUsed !== undefined ? { hintsUsed: data.hintsUsed } : {}),
            ...(data.undosUsed !== undefined ? { undosUsed: data.undosUsed } : {}),
            ...(data.redosUsed !== undefined ? { redosUsed: data.redosUsed } : {}),
        };

        const { data: { session } } = await supabase.auth.getSession();
        // A guest has no account on the server: their progress stays on this device.
        if (session?.user.is_anonymous) {
            if (session.user.id !== data.studentid) return null;
            const puzzleRating = Number(data.puzzleRating);
            if (!Number.isFinite(puzzleRating)) throw new Error('This puzzle has no rating to score against.');
            const saved = await recordGuestResult(data.studentid, {
                puzzleRating, themes: data.themes, completed: data.completed,
            });
            announceCompletionSaved(saved);
            return null;
        }

        const response = await fetch(`${getApiUrl()}/puzzles/completed`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${session?.access_token}`,
            },
            body: JSON.stringify(payload),
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.error || 'Failed to post completed puzzle');
        }

        // Hand the new numbers to the screens, unless the player signed out or switched meanwhile.
        const { data: { session: now } } = await supabase.auth.getSession();
        if (now?.user.id === data.studentid) {
            const finite = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : undefined;
            const themeRatings: Record<string, number> = {};
            for (const [theme, rating] of Object.entries(result?.theme_ratings ?? {})) {
                const value = finite(rating);
                if (value !== undefined) themeRatings[theme] = value;
            }
            announceCompletionSaved({
                userId: data.studentid,
                rating: finite(result?.rating),
                puzzlesCompleted: finite(result?.puzzles_completed),
                themeRatings,
            });
        }

        return result;
    } catch (error) {
        console.error('Error posting completed puzzle:', error);
        throw error;
    }
}