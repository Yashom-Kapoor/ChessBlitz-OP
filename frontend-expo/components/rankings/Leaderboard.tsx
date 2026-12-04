import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import Avatar from '@/components/Avatar';
import RankingItem from '@/components/rankings/Rank';
import ChunkyButton from '@/components/ui/ChunkyButton';
import { MEDAL, SHADOW, WHITE } from '@/constants/Colors';
import { tabColor } from '@/constants/tabs';
import { useTheme } from '@/context/ThemeContext';
import { useIsTablet } from '@/hooks/useIsTablet';
import type { getRankings, LeaderboardPeriod } from '@/api/Rankings';
import type { Classroom } from '@/api/Classrooms';

type Player = Awaited<ReturnType<typeof getRankings>>['rankings'][number];
type Props = {
  period: LeaderboardPeriod;
  classroom: Classroom | null;
  onEnroll: () => void;
  players: Player[];
  loading: boolean;
  error: boolean;
  /** A pull-to-refresh failed, while the standings already on screen stay up. */
  refreshError: boolean;
  photosUnavailable: boolean;
};

const displayName = (player: Player) => player.isYou ? `${player.name} (You)` : player.name;
const standing = (player: Player) => `Rank ${player.rank}, ${displayName(player)}, ${player.rating} Elo`;

function Podium({ players }: { players: Player[] }) {
  const { theme } = useTheme();
  const isTablet = useIsTablet();
  const heights = isTablet ? [0, 96, 68, 48] : [0, 72, 52, 36];
  const steps = [MEDAL.silver, MEDAL.gold, MEDAL.bronze];
  return (
    <View style={styles.podium}>
      {[1, 0, 2].map((index, place) => {
        const player = players[index];
        if (!player) return <View key={place} style={styles.podiumColumn} />;
        return (
          <View key={player.userId ?? `${player.rank}-${player.name}`} accessible
            accessibilityLabel={standing(player)} style={styles.podiumColumn}>
            <Text numberOfLines={1} style={[styles.name, { color: theme.primaryText, fontSize: isTablet ? 16 : 13 }]}>
              {displayName(player)}
            </Text>
            <Text style={[styles.score, { color: theme.primaryText, fontSize: isTablet ? 22 : 18 }]}>{player.rating}</Text>
            <View style={{ marginVertical: 8 }}>
              <Avatar name={player.name} uri={player.avatarUrl} size={isTablet ? 72 : 56} />
            </View>
            <View style={[styles.step, { height: heights[player.rank] ?? heights[3], backgroundColor: steps[place] }]}>
              <Text style={[styles.stepRank, { color: place === 2 ? WHITE : SHADOW }]}>{player.rank}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

export default function Leaderboard({ period, classroom, onEnroll, players, loading, error, refreshError, photosUnavailable }: Props) {
  const { theme } = useTheme();
  const isTablet = useIsTablet();
  const weekly = period === 'weekly';
  const title = weekly ? classroom?.name || 'Classroom' : 'All players';
  const hasStandings = !loading && !error && players.length > 0;
  const color = tabColor('classroom', theme.dark);

  let body;
  if (loading && !players.length) {
    body = <ActivityIndicator style={styles.notice} color={theme.primaryText} accessibilityLabel="Loading rankings" />;
  } else if (error) {
    body = (
      <Text style={[styles.noticeText, { color: theme.primaryText }]}>
        Could not load rankings. Pull down to try again.
      </Text>
    );
  } else if (weekly && !classroom) {
    body = (
      <View style={styles.notice}>
        <Text style={[styles.noticeText, { color: theme.primaryText }]}>
          Join a classroom to see its weekly standings.
        </Text>
        <ChunkyButton color={color} title="Open profile" accessibilityLabel="Open profile" onPress={onEnroll} />
      </View>
    );
  } else if (!players.length) {
    body = (
      <Text style={[styles.noticeText, { color: theme.primaryText }]}>
        {weekly ? 'No rated puzzles played in your classroom this week.' : 'No ranked players yet.'}
      </Text>
    );
  } else {
    body = (
      <View style={{ gap: isTablet ? 16 : 12 }}>
        <Podium players={players} />
        {photosUnavailable && (
          <Text style={[styles.noticeText, { color: theme.primaryText }]}>
            Profile photos are temporarily unavailable.
          </Text>
        )}
        {players.slice(3).map(player => (
          <RankingItem key={player.userId ?? `${player.rank}-${player.name}`} rank={player.rank} name={player.name}
            rating={player.rating} isYou={player.isYou} avatarUrl={player.avatarUrl} />
        ))}
      </View>
    );
  }

  return (
    <View style={{ gap: isTablet ? 20 : 16 }}>
      <Text accessibilityRole="header" style={[styles.title, { color: theme.primaryText, fontSize: isTablet ? 28 : 22 }]}>
        {title}
      </Text>
      <Text style={[styles.caption, { color: theme.primaryText }]}>
        {weekly ? 'Weekly leaderboard · Elo gained since Monday' : 'Overall leaderboard · Elo rating'}
      </Text>
      {refreshError && hasStandings && (
        <Text style={[styles.noticeText, { color: theme.primaryText }]}>
          Could not load rankings. Pull down to try again.
        </Text>
      )}
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: 'Nunito', fontWeight: '900', textAlign: 'center' },
  caption: { fontFamily: 'Nunito', fontWeight: '700', textAlign: 'center', opacity: 0.8 },
  podium: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  podiumColumn: { flex: 1, minWidth: 0, alignItems: 'center' },
  name: { maxWidth: '100%', fontFamily: 'Nunito', fontWeight: '800', textAlign: 'center' },
  score: { fontFamily: 'Nunito', fontWeight: '900' },
  step: { alignSelf: 'stretch', borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  stepRank: { fontFamily: 'Nunito', fontWeight: '900', fontSize: 18 },
  notice: { paddingVertical: 24, gap: 16 },
  noticeText: { fontFamily: 'Nunito', fontWeight: '700', textAlign: 'center', fontSize: 16 },
});
