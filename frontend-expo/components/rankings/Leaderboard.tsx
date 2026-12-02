import React from 'react';
import { ActivityIndicator, FlatList, Platform, Pressable, RefreshControl, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Feather, FontAwesome6 } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Avatar from '@/components/Avatar';
import { useIsTablet } from '@/hooks/useIsTablet';
import type { getRankings, LeaderboardPeriod } from '@/api/Rankings';
import type { Classroom } from '@/api/Classrooms';

type Player = Awaited<ReturnType<typeof getRankings>>['rankings'][number];
type Props = {
  period: LeaderboardPeriod;
  onPeriodChange: (period: LeaderboardPeriod) => void;
  classroom: Classroom | null;
  onEnroll: () => void;
  players: Player[];
  loading: boolean;
  refreshing: boolean;
  error: boolean;
  photosUnavailable: boolean;
  onRefresh: () => void;
  onBack: () => void;
};

const slate = '#464A62';
const white = '#FFFFFF';
const podiumHeight = [0, 65, 46, 32];
const displayName = (player: Player) => player.isYou ? `${player.name} (You)` : player.name;
const standing = (player: Player) => `Rank ${player.rank}, ${displayName(player)}, ${player.rating} Elo`;

function Score({ value, size }: { value: number; size: number }) {
  return (
    <View style={[styles.inline, { gap: size * 0.26 }]}>
      <View style={styles.tilt}>
        <FontAwesome6 name="puzzle-piece" solid size={size * 0.76} color={white} />
      </View>
      <Text numberOfLines={1} style={[styles.bold, { fontSize: size }]}>{value}</Text>
    </View>
  );
}

function Podium({ players, scale }: { players: Player[]; scale: number }) {
  return (
    <View style={[styles.podium, { gap: 5 * scale, marginTop: 6 * scale, marginBottom: 12 * scale }]}>
      {[2, 1, 3].map(rank => {
        const player = players[rank - 1];
        if (!player) return <View key={rank} style={styles.podiumColumn} />;
        return (
          <View key={rank} accessible accessibilityLabel={standing(player)} style={styles.podiumColumn}>
            <Text numberOfLines={1} style={[styles.podiumName, { fontSize: 12 * scale }]}>{displayName(player)}</Text>
            <Score value={player.rating} size={19 * scale} />
            <View style={{ marginTop: 5 * scale }}>
              <Avatar name={player.name} uri={player.avatarUrl} size={48 * scale} />
            </View>
            <View style={[styles.step, { height: podiumHeight[rank] * scale, borderRadius: 9 * scale,
              backgroundColor: rank === 1 ? '#FAEE7C' : '#EDEAC0' }]}>
              <View style={[styles.star, { marginTop: 2 * scale, width: 29 * scale, height: 29 * scale }]}>
                <FontAwesome6 name="star" solid size={23 * scale} color={white} style={styles.starGlow} />
                <Text style={[styles.starNumber, { fontSize: 14 * scale }]}>{rank}</Text>
              </View>
            </View>
          </View>
        );
      })}
    </View>
  );
}

export default function Leaderboard({ period, onPeriodChange, classroom, onEnroll, players, loading, refreshing,
  error, photosUnavailable, onRefresh, onBack }: Props) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isTablet = useIsTablet();
  // Expo's phone tab navigator floats at the top of the viewport on web.
  const headerInset = Platform.OS === 'web' && !isTablet ? Math.max(insets.top, 64) : insets.top;
  const scale = Math.min(width, 720) / 390;
  const weekly = period === 'weekly';
  const title = weekly ? classroom?.name || 'Classroom' : 'All Players';
  const hasStandings = !loading && !error && players.length > 0;

  let podiumOrStatus;
  if (loading) {
    podiumOrStatus = <ActivityIndicator style={styles.notice} color={white} accessibilityLabel="Loading rankings" />;
  } else if (error) {
    podiumOrStatus = (
      <Pressable accessibilityRole="button" onPress={onRefresh} style={styles.notice}>
        <Text style={styles.noticeText}>Could not load rankings. Tap to retry.</Text>
      </Pressable>
    );
  } else if (weekly && !classroom) {
    podiumOrStatus = (
      <View style={styles.notice}>
        <Text style={styles.noticeText}>Join a classroom to see its weekly standings.</Text>
        <Pressable accessibilityRole="button" style={styles.enroll} onPress={onEnroll}>
          <Text style={styles.bold}>Open profile</Text>
        </Pressable>
      </View>
    );
  } else if (!players.length) {
    podiumOrStatus = (
      <Text style={[styles.notice, styles.noticeText]}>
        {weekly ? 'No rated puzzles played in your classroom this week.' : 'No ranked players yet.'}
      </Text>
    );
  } else {
    podiumOrStatus = <Podium players={players} scale={scale} />;
  }

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: headerInset }]}>
        <View style={[styles.headerLine, { height: 75 * scale, paddingTop: 14 * scale }]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={onBack}
            style={({ pressed }) => [styles.back, { left: 13 * scale, top: 7 * scale, opacity: pressed ? 0.55 : 1 }]}>
            <Feather name="arrow-left" color={white} size={28 * scale} />
          </Pressable>
          <Text accessibilityRole="header" numberOfLines={1} style={[styles.title, { fontSize: 24 * scale }]}>{title}</Text>
        </View>
        <View style={[styles.switchTrack, { marginBottom: 12 * scale }]} accessibilityRole="tablist">
          {(['weekly', 'overall'] as const).map(option => (
            <Pressable key={option} accessibilityRole="tab" accessibilityState={{ selected: period === option }}
              hitSlop={{ top: 5, bottom: 5 }} onPress={() => onPeriodChange(option)}
              style={[styles.switchOption, { minHeight: 32 * scale, minWidth: 76 * scale }, period === option && styles.selected]}>
              <Text style={[styles.bold, { fontSize: 12 * scale, color: period === option ? slate : white }]}>
                {option === 'weekly' ? 'Weekly' : 'Overall'}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
      <FlatList
        key={period}
        data={hasStandings ? players.slice(3) : []}
        keyExtractor={player => player.userId ?? `${player.rank}-${player.name}`}
        contentContainerStyle={[styles.content, { paddingTop: 18 * scale, paddingBottom: insets.bottom + (isTablet ? 140 : 28) }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={white} colors={[slate]} />}
        ListHeaderComponent={
          <>
            <View style={styles.toolbar}>
              <View style={[styles.headingGroup, { gap: 8 * scale }]}>
                <FontAwesome6 name="medal" solid size={16 * scale} color={white} />
                <Text accessibilityRole="header" style={[styles.bold, { fontSize: 13 * scale, flexShrink: 1 }]}>{weekly ? 'Weekly Leaderboard' : 'Overall Leaderboard'}</Text>
              </View>
              <View accessible accessibilityLabel={weekly ? 'Net Elo gained since Monday at 00:00 UTC' : 'Overall Elo rating'}
                style={[styles.pill, { width: 79 * scale, minHeight: 27 * scale, borderRadius: 20 * scale, gap: 5 * scale }]}>
                <FontAwesome6 name="puzzle-piece" solid size={15 * scale} color="#DDDDDD" />
                <Text style={[styles.bold, { fontSize: 12 * scale, color: '#DDDDDD' }]}>Elo</Text>
              </View>
            </View>
            {podiumOrStatus}
            {hasStandings && photosUnavailable && <Text style={styles.noticeText}>Profile photos are temporarily unavailable.</Text>}
          </>
        }
        renderItem={({ item }) => (
          <View accessible accessibilityLabel={standing(item)} style={[styles.listRow, { minHeight: 39 * scale, paddingHorizontal: 5 * scale }]}>
            <Text style={[styles.bold, { width: 34 * scale, fontSize: 19 * scale }]}>{item.rank}</Text>
            <Avatar name={item.name} uri={item.avatarUrl} size={24 * scale} />
            <Text numberOfLines={1} style={[styles.rowName, { fontSize: 12 * scale, marginLeft: 16 * scale }]}>{displayName(item)}</Text>
            <Score value={item.rating} size={13 * scale} />
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#2B2D3A' },
  header: { backgroundColor: slate },
  switchTrack: { alignSelf: 'center', flexDirection: 'row', padding: 3, borderRadius: 24, backgroundColor: '#333648' },
  switchOption: { borderRadius: 20, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 9 },
  selected: { backgroundColor: '#FAEE7C' },
  enroll: { minHeight: 44, alignSelf: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  headerLine: { width: '100%', maxWidth: 720, alignSelf: 'center', justifyContent: 'center', alignItems: 'center' },
  back: { position: 'absolute', bottom: 0, minWidth: 44, alignItems: 'center', justifyContent: 'center', zIndex: 1 },
  title: { maxWidth: '68%', fontFamily: 'Nunito', fontWeight: '800', color: white },
  content: { width: '83.3333%', maxWidth: 600, alignSelf: 'center' },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  headingGroup: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingLeft: 3 },
  inline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  tilt: { transform: [{ rotate: '-14deg' }] },
  bold: { color: white, fontFamily: 'Nunito', fontWeight: '900' },
  pill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: slate, backgroundColor: '#2B2D3A', boxShadow: '0 0 5px #62678180' },
  podium: { flexDirection: 'row', alignItems: 'flex-end' },
  podiumColumn: { flex: 1, minWidth: 0, alignItems: 'center' },
  podiumName: { maxWidth: '100%', color: white, fontFamily: 'Nunito', fontWeight: '800' },
  step: { alignSelf: 'stretch', alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: '#101016' },
  star: { alignItems: 'center', justifyContent: 'center' },
  starGlow: { textShadowColor: '#FFFFFFB0', textShadowRadius: 5, textShadowOffset: { width: 0, height: 0 } },
  starNumber: { position: 'absolute', textAlign: 'center', color: slate, fontFamily: 'Nunito', fontWeight: '900' },
  listRow: { flexDirection: 'row', alignItems: 'center' },
  rowName: { flex: 1, marginRight: 4, color: white, fontFamily: 'Nunito', fontWeight: '800' },
  notice: { paddingVertical: 24 },
  noticeText: { color: white, fontFamily: 'Nunito', textAlign: 'center', fontSize: 15 },
});
