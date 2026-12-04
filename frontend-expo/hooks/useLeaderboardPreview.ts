import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { supabase } from '@/api/SupabaseClient';
import { getRankings } from '@/api/Rankings';
import { onConnectionRestored } from '@/utils/network';

export type LeaderboardScore = { name: string; rating: number; student_id?: string; rank: number; avatarUrl?: string | null };
export type LeaderboardStatus = 'loading' | 'ready' | 'error';

/**
 * The signed-in player's row on the global leaderboard with the players just above and below.
 * Reloads on each visit to the screen and when the connection comes back, keeping the last result
 * on screen while it does, and forgets it when the player signs out or another player signs in.
 */
export function useLeaderboardPreview() {
    const [preview, setPreview] = useState<{ playerId: string; scores: LeaderboardScore[] }>();
    const [status, setStatus] = useState<LeaderboardStatus>('loading');
    const cached = useRef<typeof preview>(undefined);
    const request = useRef<AbortController | null>(null);
    // Bumped when the connection comes back, which re-runs the focused load below.
    const [reloads, setReloads] = useState(0);

    useEffect(() => onConnectionRestored(() => setReloads(n => n + 1)), []);

    useEffect(() => {
        const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
            if (event === 'SIGNED_OUT' || (cached.current && cached.current.playerId !== session?.user.id)) {
                request.current?.abort();
                cached.current = undefined;
                setPreview(undefined);
                setStatus('loading');
            }
        });
        return () => subscription.unsubscribe();
    }, []);

    useFocusEffect(useCallback(() => {
        const controller = new AbortController();
        request.current = controller;
        if (!cached.current) setStatus('loading');

        async function load() {
            const { data: { session } } = await supabase.auth.getSession();
            if (controller.signal.aborted) return;
            if (cached.current && cached.current.playerId !== session?.user.id) {
                cached.current = undefined;
                setPreview(undefined);
                setStatus('loading');
            }
            if (!session) throw new Error('No session');
            const result = await getRankings();
            const ranked = result.rankings.map(row => ({
                name: row.name, rating: row.rating, student_id: row.userId ?? undefined,
                rank: row.rank, avatarUrl: row.avatarUrl,
            }));
            const playerIndex = ranked.findIndex(row => row.student_id === session.user.id);
            const neighbors = playerIndex < 0 ? [] : ranked.slice(Math.max(0, playerIndex - 1), playerIndex + 2);
            if (controller.signal.aborted) return;
            cached.current = { playerId: session.user.id, scores: neighbors };
            setPreview(cached.current);
            setStatus('ready');
        }
        load().catch(() => { if (!controller.signal.aborted && !cached.current) setStatus('error'); });
        return () => controller.abort();
    }, [reloads]));

    return { scores: preview?.scores ?? [], playerId: preview?.playerId, status };
}
