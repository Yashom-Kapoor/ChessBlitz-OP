import React, { useCallback, useRef, useState } from 'react';
import { RefreshControl } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import TabPage from '@/components/TabPage';
import Leaderboard from '@/components/rankings/Leaderboard';
import SegmentedToggle from '@/components/ui/SegmentedToggle';
import { getRankings, type LeaderboardPeriod } from '@/api/Rankings';
import { tabColor } from '@/constants/tabs';
import { useTheme } from '@/context/ThemeContext';
import { layout } from '@/constants/Layout';
import { useIsTablet } from '@/hooks/useIsTablet';
import { useUser } from '@/context/UserContext';

type Standings = {
  period: LeaderboardPeriod;
  account: string | null;
  data: Awaited<ReturnType<typeof getRankings>> | null;
  status: 'loading' | 'ready' | 'error';
};

const PERIODS = ['overall', 'weekly'] as const;

export default function ClassroomScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const isTablet = useIsTablet();
  const { authUserId } = useUser();
  const [period, setPeriod] = useState<LeaderboardPeriod>('overall');
  const [standings, setStandings] = useState<Standings | null>(null);
  const [refreshError, setRefreshError] = useState(false);
  const requestVersion = useRef(0);
  const standingsRef = useRef(standings);
  standingsRef.current = standings;

  const fetchRankings = useCallback(async (refresh = false) => {
    const version = ++requestVersion.current;
    if (!refresh) setRefreshError(false);
    const previous = standingsRef.current;
    const kept = previous?.period === period && previous.account === authUserId ? previous.data : null;
    const loadingState: Standings = { period, account: authUserId, status: 'loading', data: kept };
    standingsRef.current = loadingState;
    setStandings(loadingState);
    try {
      const data = await getRankings(period);
      if (version !== requestVersion.current) return;
      setRefreshError(false);
      setStandings({ period, account: authUserId, status: 'ready', data });
    } catch {
      if (version !== requestVersion.current) return;
      if (refresh && kept) setRefreshError(true);
      setStandings({ period, account: authUserId, status: kept ? 'ready' : 'error', data: kept });
    }
  }, [period, authUserId]);

  useFocusEffect(useCallback(() => {
    void fetchRankings();
    return () => { requestVersion.current += 1; };
  }, [fetchRankings]));

  const current = standings?.period === period && standings.account === authUserId ? standings : null;
  const data = current?.data ?? null;
  const firstLoad = !current || (current.status === 'loading' && !current.data);

  return (
    <TabPage tab="classroom" loading={firstLoad} contentStyle={{ gap: layout(isTablet).page.gap }}
      refreshControl={<RefreshControl refreshing={current?.status === 'loading' && !!current.data}
        onRefresh={() => { void fetchRankings(true); }}
        tintColor={theme.primaryText} colors={[theme.primaryText]} />}>
      <SegmentedToggle options={['Overall', 'Weekly']} value={PERIODS.indexOf(period)} color={tabColor('classroom', theme.dark)}
        onChange={index => setPeriod(PERIODS[index])} />
      <Leaderboard period={period} classroom={data?.classroom ?? null} players={data?.rankings ?? []}
        loading={current?.status === 'loading' && !data} error={current?.status === 'error'}
        refreshError={refreshError} photosUnavailable={data?.photosUnavailable ?? false}
        onEnroll={() => router.navigate('/profile')} />
    </TabPage>
  );
}
