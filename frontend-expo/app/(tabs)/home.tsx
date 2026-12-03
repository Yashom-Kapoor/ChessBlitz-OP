import TabletHome from '@/components/home/TabletHome';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { supabase } from '@/api/SupabaseClient';
import { getRankings } from '@/api/Rankings';
import { useIsTablet } from '@/hooks/useIsTablet';

type Score = { name: string; rating: number; student_id?: string; rank: number; avatarUrl?: string | null };

export default function HomeScreen() {
    const isTablet = useIsTablet();
    const [preview, setPreview] = useState<{ playerId: string; scores: Score[] }>();
    const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
    const cached = useRef<typeof preview>(undefined);
    const request = useRef<AbortController | null>(null);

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
    }, []));


    return <TabletHome scores={preview?.scores ?? []} playerId={preview?.playerId} status={status} isTablet={isTablet} />;
}
