import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import PlayerAvatar from '@/components/Avatar';
import { useTheme } from '@/context/ThemeContext';
import { useUser } from '@/context/UserContext';
import type { LeaderboardScore, LeaderboardStatus } from '@/hooks/useLeaderboardPreview';
import HomeIcon from './HomeIcon';
import { useHomeLayout } from './layout';
import SectionTitle from './SectionTitle';

type Props = { scores: LeaderboardScore[]; playerId?: string; status: LeaderboardStatus };

/** The player's place on the global leaderboard with their neighbours; opens the full rankings. */
export default function LeaderboardCard({ scores, playerId, status }: Props) {
    const router = useRouter();
    const { userData, isGuest } = useUser();
    const { theme } = useTheme();
    const { u, compact, row, cardInset, label } = useHomeLayout();
    const { panel, background, primaryText: text, accent } = theme;
    const emptyTitle = status === 'loading' ? 'Loading rankings…'
        : status === 'error' ? 'Rankings unavailable'
        // Guests play without an account, so they never get a row of their own.
        : isGuest ? 'Create an account to appear on the leaderboard' : 'Not ranked yet';

    return (
        <View>
            <SectionTitle icon="medal" caption="Global Leaderboard" />
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="View full global rankings"
                onPress={() => router.navigate('/(tabs)/classroom')}
                style={{ marginTop: compact ? 10 : u(14), minHeight: scores.length ? undefined : (compact ? 78 : u(116)),
                    borderRadius: u(33), backgroundColor: panel, paddingVertical: compact ? 16 : u(19),
                    paddingHorizontal: cardInset, justifyContent: 'center' }}>
                {scores.length ? scores.map(score => {
                    const you = score.student_id != null && score.student_id === playerId;
                    const color = you ? accent : text;
                    return (
                        <View key={score.rank} style={[row, { minHeight: compact ? 44 : u(83), gap: compact ? 9 : u(34) }]}>
                            <Text style={[label(43, color), { minWidth: u(46), textAlign: 'center' }]}>{score.rank}</Text>
                            <PlayerAvatar name={you ? userData.name : score.name} uri={score.avatarUrl} size={Math.max(28, u(50))} />
                            <Text numberOfLines={1} style={[label(26, color), { flex: 1, minWidth: 0 }]}>{you ? 'You' : score.name}</Text>
                            <Text style={label(26, color)}>{score.rating}</Text>
                        </View>
                    );
                }) : (
                    <View style={{ gap: Math.max(12, u(15)) }}>
                        <View style={[row, { gap: Math.max(12, u(16)) }]}>
                            <View style={{ width: Math.max(36, u(48)), aspectRatio: 1, borderRadius: 30,
                                backgroundColor: background, alignItems: 'center', justifyContent: 'center' }}>
                                <HomeIcon name="medal" size={Math.max(18, u(24))} color={text} />
                            </View>
                            <Text style={[label(24), { flex: 1 }]}>{emptyTitle}</Text>
                        </View>
                        <View style={[row, { alignSelf: 'flex-end', gap: 6 }]}>
                            <Text style={[label(21, accent), { fontWeight: '800' }]}>View rankings</Text>
                            <MaterialIcons name="arrow-forward" size={Math.max(16, u(21))} color={accent} />
                        </View>
                    </View>
                )}
            </TouchableOpacity>
        </View>
    );
}
