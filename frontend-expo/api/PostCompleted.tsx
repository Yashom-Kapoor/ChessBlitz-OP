import { getApiUrl } from "@/constants/urls";
import { supabase } from "@/api/SupabaseClient";
import { announceCompletionSaved, trackCompletion } from "@/utils/pendingCompletion";

export interface CompletedPuzzleData {
    studentid: string;
    puzzleid: string;
    completed: boolean;
    timeElapsed?: number; // seconds
    hintsUsed?: number;
    undosUsed?: number;
    redosUsed?: number;
}

/** Saves a result. Screens that reload rating or coins wait for it via `waitForPendingCompletion`. */
export function postCompletedPuzzle(data: CompletedPuzzleData): Promise<unknown> {
    const save = sendCompletedPuzzle(data);
    trackCompletion(save);
    return save;
}

async function sendCompletedPuzzle(data: CompletedPuzzleData): Promise<unknown> {
    try {
        const payload = {
            studentid: data.studentid,
            puzzleid: data.puzzleid,
            completed: data.completed,
            ...(data.timeElapsed !== undefined ? { time_elapsed: data.timeElapsed } : {}),
            ...(data.hintsUsed !== undefined ? { hintsUsed: data.hintsUsed } : {}),
            ...(data.undosUsed !== undefined ? { undosUsed: data.undosUsed } : {}),
            ...(data.redosUsed !== undefined ? { redosUsed: data.redosUsed } : {}),
        };

        const { data: { session } } = await supabase.auth.getSession();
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