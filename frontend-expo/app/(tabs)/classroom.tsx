import React, { useCallback, useRef, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import Leaderboard from '@/components/rankings/Leaderboard';
import { getRankings, type LeaderboardPeriod } from '@/api/Rankings';
import { useUser } from '@/context/UserContext';

type Standings = {
  period: LeaderboardPeriod;
  account: string | null;
  data: Awaited<ReturnType<typeof getRankings>> | null;
  status: 'loading' | 'ready' | 'error';
};

export default function ClassroomScreen() {
  const router = useRouter();
  const { authUserId } = useUser();
  const [period, setPeriod] = useState<LeaderboardPeriod>('overall');
  const [standings, setStandings] = useState<Standings | null>(null);
  const requestVersion = useRef(0);

  const fetchRankings = useCallback(async (refresh = false) => {
    const version = ++requestVersion.current;
    setStandings(previous => ({
      period, account: authUserId, status: 'loading',
      data: refresh && previous?.period === period && previous.account === authUserId ? previous.data : null,
    }));
    try {
      const data = await getRankings(period);
      if (version === requestVersion.current) setStandings({ period, account: authUserId, status: 'ready', data });
    } catch {
      if (version === requestVersion.current) setStandings({ period, account: authUserId, status: 'error', data: null });
    }
  }, [period, authUserId]);

  useFocusEffect(useCallback(() => {
    void fetchRankings();
    return () => { requestVersion.current += 1; };
  }, [fetchRankings]));

  const current = standings?.period === period && standings.account === authUserId ? standings : null;
  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.navigate('/(tabs)/home');
  };

  return (
    <Leaderboard period={period} onPeriodChange={setPeriod} classroom={current?.data?.classroom ?? null}
      players={current?.data?.rankings ?? []} photosUnavailable={current?.data?.photosUnavailable ?? false}
      loading={!current || (current.status === 'loading' && !current.data)}
      refreshing={current?.status === 'loading' && !!current.data} error={current?.status === 'error'}
      onRefresh={() => { void fetchRankings(true); }} onBack={goBack} onEnroll={() => router.navigate('/profile')} />
  );
}
