import { View } from 'react-native';
import TabPage from '@/components/TabPage';
import GoalCard from '@/components/home/GoalCard';
import LeaderboardCard from '@/components/home/LeaderboardCard';
import ShortcutTiles from '@/components/home/ShortcutTiles';
import { useHomeLayout } from '@/components/home/layout';
import { useLeaderboardPreview } from '@/hooks/useLeaderboardPreview';

export default function HomeScreen() {
    const leaderboard = useLeaderboardPreview();
    const { content, spacing } = useHomeLayout();

    // Home sizes its own cards from the screen width, so it skips the page's standard width.
    return (
        <TabPage tab="home" heading={false} fullBleed>
            <View style={[content, { gap: spacing }]}>
                <GoalCard />
                <ShortcutTiles />
                <LeaderboardCard {...leaderboard} />
            </View>
        </TabPage>
    );
}
