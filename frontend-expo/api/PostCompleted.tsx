import { getApiUrl } from "@/constants/urls";
import { supabase } from "@/api/SupabaseClient";
import { trackCompletion } from "@/utils/pendingCompletion";
import type { RatedBoard } from "./BoardReward";

type SavedAttempt = { board?: RatedBoard };

export interface CompletedPuzzleData {
    studentid: string;
    boardId?: string;
    puzzleid: string;
    completed: boolean;
    timeElapsed?: number; // seconds
    hintsUsed?: number;
    undosUsed?: number;
    redosUsed?: number;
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

        return result;
    } catch (error) {
        console.error('Error posting completed puzzle:', error);
        throw error;
    }
}