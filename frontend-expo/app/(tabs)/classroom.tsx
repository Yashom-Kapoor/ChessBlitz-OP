import React, { useCallback, useRef, useState } from 'react';
import { Text, RefreshControl } from 'react-native';
import RankingItem from '@/components/rankings/Rank';
import TabPage from '@/components/TabPage';
import { useFocusEffect } from 'expo-router';
import { useTheme } from '@/context/ThemeContext';
import GlobalStyle from '@/context/GlobalStyle';
import { layout } from '@/constants/Layout';
import { getRankings } from '@/api/Rankings';
import { useIsTablet } from '@/hooks/useIsTablet';

type RankingData = Awaited<ReturnType<typeof getRankings>>['rankings'][number];

// Still shows the rankings; this tab is becoming the classroom.
export default function ClassroomScreen() {
  const { theme } = useTheme();
  const isTablet = useIsTablet();
  const [rankings, setRankings] = useState<RankingData[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);
  const [photosUnavailable, setPhotosUnavailable] = useState(false);
  const requestVersion = useRef(0);
  const loaded = useRef(false);

  const fetchRankings = useCallback(async (refresh = false) => {
    const version = ++requestVersion.current;
    if (refresh) setRefreshing(true);
    // Once rankings are on screen, later visits refresh them in place instead of blanking the tab.
    else if (!loaded.current) setLoading(true);
    try {
      const result = await getRankings();
      if (version !== requestVersion.current) return;
      setRankings(result.rankings);
      setPhotosUnavailable(result.photosUnavailable);
      setError(false);
      loaded.current = true;
    } catch {
      // A failed visit-time refresh keeps the rankings already shown; a pull-to-refresh says it failed.
      if (version === requestVersion.current && (refresh || !loaded.current)) setError(true);
    } finally {
      if (version === requestVersion.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  // Reload on each visit to pick up photos changed by any player.
  useFocusEffect(useCallback(() => {
    void fetchRankings();
    return () => { requestVersion.current += 1; };
  }, [fetchRankings]));

  const styles = GlobalStyle(theme, isTablet);
  return (
    <TabPage tab="classroom" loading={loading} contentStyle={{ gap: layout(isTablet).page.gap }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { void fetchRankings(true); }}
        tintColor={theme.primaryText} colors={[theme.primaryText]} />}>
      {error && (
        <Text style={{ ...styles.b, color: theme.primaryText }}>
          Could not load rankings. Pull down to try again.
        </Text>
      )}
      {!error && photosUnavailable && (
        <Text style={{ ...styles.b, color: theme.primaryText }}>
          Profile photos are temporarily unavailable.
        </Text>
      )}
      {!error && rankings.map((r) => (
        <RankingItem key={r.userId ?? `${r.rank}-${r.name}`} rank={r.rank} name={r.name} rating={r.rating}
          isYou={r.isYou} avatarUrl={r.avatarUrl} />
      ))}
    </TabPage>
  );
}
