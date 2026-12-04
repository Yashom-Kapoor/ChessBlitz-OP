import { getApiUrl } from "@/constants/urls";
import { supabase } from "@/api/SupabaseClient";
import { HINT_TIMEOUT_MS } from "@/constants/hints";

/**
 * GET /puzzles/<id>/hints/<ply>
 *   -> { "hint": <tier 2>, "tiers": [5 strings, most general first], "source", "cached" }
 *
 * The backend answers from its cache, or with template hints if a puzzle's real hints are still
 * being generated, so this is normally quick. It gives up after HINT_TIMEOUT_MS.
 */
type HintResponse = { hint?: unknown; tiers?: unknown; source?: unknown; cached?: unknown };

export type HintTiersResult = {
    tiers: string[];
    /**
     * True for template hints the backend sent because this puzzle's real hints were still being
     * generated. Ask again on the next tap to pick up the real ones.
     */
    provisional: boolean;
};

async function requestHint(puzzleId: string, moveNumber: number): Promise<HintResponse> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), HINT_TIMEOUT_MS);
    try {
        const { data: { session } } = await supabase.auth.getSession();
        const response = await fetch(`${getApiUrl()}/puzzles/${encodeURIComponent(puzzleId)}/hints/${moveNumber}`, {
            headers: { Authorization: `Bearer ${session?.access_token}` },
            signal: controller.signal,
        });
        if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));
            throw new Error(errorData.error || `HTTP error! status: ${response.status}`);
        }
        return await response.json();
    } catch (err) {
        if (controller.signal.aborted) {
            throw new Error("The hint took too long.");
        }
        throw new Error(err instanceof Error ? err.message : "An unknown error occurred while fetching the hint.");
    } finally {
        clearTimeout(timer);
    }
}

/** One hint (tier 2, the tactical idea). Used by lesson puzzles. */
export async function fetchHint(puzzleId: string, moveNumber: number): Promise<string> {
    const data = await requestHint(puzzleId, moveNumber);
    if (typeof data.hint !== "string" || !data.hint) {
        throw new Error("No hint available.");
    }
    return data.hint;
}

/** Every hint tier for one move, most general first. Falls back to the single hint. */
export async function fetchHintTiers(puzzleId: string, moveNumber: number): Promise<HintTiersResult> {
    const data = await requestHint(puzzleId, moveNumber);
    const provisional = data.source === "template" && data.cached === false;
    if (Array.isArray(data.tiers)) {
        const tiers = data.tiers.filter((t): t is string => typeof t === "string" && t.trim().length > 0);
        if (tiers.length) {
            return { tiers, provisional };
        }
    }
    if (typeof data.hint === "string" && data.hint) {
        return { tiers: [data.hint], provisional };
    }
    throw new Error("No hint available.");
}
