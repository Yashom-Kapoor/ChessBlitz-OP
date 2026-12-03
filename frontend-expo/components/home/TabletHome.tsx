import PlayerAvatar from '@/components/Avatar';
import { useUser } from '@/context/UserContext';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useRouter } from 'expo-router';
import { ScrollView, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import HomeIcon, { HomeIconName } from './HomeIcon';

export const homePalette = { surface: '#2B2D3A', panel: '#464A62', text: '#DDDDDD', accent: '#FAEE7C' };
export const tabletHomeScale = (width: number) => Math.min(width, 1024) / 912;
type Props = {
    scores: { name: string; rating: number; student_id?: string; rank: number; avatarUrl?: string | null }[];
    playerId?: string;
    isTablet: boolean;
    status: 'loading' | 'ready' | 'error';
};

export default function TabletHome({ scores, playerId, status, isTablet }: Props) {
    const router = useRouter();
    const { userData } = useUser();
    const { width } = useWindowDimensions();
    const { left, right } = useSafeAreaInsets();
    const usableWidth = width - left - right;
    const scale = tabletHomeScale(usableWidth);
    const u = (value: number) => value * scale;
    const { surface, panel, text, accent } = homePalette;
    const params = { isTablet: String(isTablet) };
    const row = { flexDirection: 'row' as const, alignItems: 'center' as const };
    const compact = usableWidth < 600;
    const sideInset = compact ? (usableWidth < 360 ? 16 : 22) : (usableWidth - u(746)) / 2;
    const contentWidth = usableWidth - 2 * sideInset;
    const content = { width: contentWidth, alignSelf: 'center' as const };
    const spacing = compact ? 18 : u(32);
    const topInset = compact ? 16 : u(18);
    const bottomInset = compact ? 20 : u(21);
    const tileGap = compact ? 16 : u(47);
    const tileHeight = (contentWidth - tileGap) / 2 * (313 / 349);
    const iconSize = Math.min(u(118) + (compact ? 8 : 0), tileHeight * 0.43);
    const label = (size: number, color = text) => ({ fontFamily: 'Nunito', fontWeight: '900' as const, fontSize: compact ? Math.max(14, u(size) + (size >= 26 ? 3 : 0)) : u(size), color });
    const cardInset = compact ? 18 : u(38);
    const emptyTitle = status === 'loading' ? 'Loading rankings…'
        : status === 'error' ? 'Rankings unavailable' : 'Not ranked yet';
    const title = (icon: HomeIconName, caption: string) => (
        <View style={[row, { paddingLeft: u(20), gap: u(14), minHeight: u(38) }]}>
            <HomeIcon name={icon} size={u(36)} color={text} />
            <Text accessibilityRole="header" style={label(28)}>{caption}</Text>
        </View>
    );

    return (
        <SafeAreaView edges={['left', 'right']} style={{ flex: 1, backgroundColor: panel }}>
            <ScrollView style={{ flex: 1, backgroundColor: surface }}
                contentContainerStyle={{ paddingTop: topInset, paddingBottom: bottomInset }}>
                <View style={[content, { gap: spacing }]}>
                    <View>
                        {title('goal', 'Today’s Goal')}
                        <View style={{ marginTop: compact ? 10 : u(22), minHeight: compact ? 86 : u(131), borderRadius: u(32), backgroundColor: panel, paddingHorizontal: cardInset, paddingVertical: compact ? 16 : u(22), justifyContent: 'center', gap: Math.max(8, u(10)) }}>
                            <Text style={[label(26, '#FFFFFF'), { fontWeight: '700' }]}>Daily Task</Text>
                            <View accessible={false} style={{ height: Math.max(8, u(16)),
                                borderRadius: 12, backgroundColor: surface }} />
                            <Text style={{ ...label(16), fontWeight: '600', color: '#D0D2DC' }}>Daily goals aren’t available yet.</Text>
                        </View>
                    </View>
                    <View style={[row, { gap: tileGap }]}>
                        {(['lessons', 'puzzles'] as const).map(name => (
                            <TouchableOpacity key={name} accessibilityRole="button" accessibilityLabel={`Open ${name}`}
                                onPress={() => router.navigate({ pathname: name === 'lessons' ? '/(tabs)/lessons' : '/(tabs)/puzzles', params })}
                                style={{ flex: 1, minHeight: tileHeight, paddingVertical: compact ? 14 : u(32), borderRadius: u(33), backgroundColor: accent, alignItems: 'center', justifyContent: 'center', gap: u(10) }}>
                                <HomeIcon name={name} size={iconSize} color={surface} />
                                <Text style={label(43, surface)}>{name}</Text>
                            </TouchableOpacity>
                        ))}
                    </View>
                    <View>
                        {title('medal', 'Global Leaderboard')}
                        <TouchableOpacity accessibilityRole="button" accessibilityLabel="View full global rankings"
                            onPress={() => router.navigate({ pathname: '/(tabs)/classroom', params })}
                            style={{ marginTop: compact ? 10 : u(14), minHeight: scores.length ? undefined : (compact ? 78 : u(116)), borderRadius: u(33), backgroundColor: panel, paddingVertical: compact ? 16 : u(19), paddingLeft: cardInset, paddingRight: cardInset, justifyContent: 'center' }}>
                            {scores.length ? scores.map(score => {
                                const you = score.student_id != null && score.student_id === playerId;
                                const color = you ? accent : '#FFFFFF';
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
                                            backgroundColor: surface, alignItems: 'center', justifyContent: 'center' }}>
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
                </View>
            </ScrollView>
        </SafeAreaView>
    );
}
