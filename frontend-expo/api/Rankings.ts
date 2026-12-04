import { getApiUrl } from '@/constants/urls';
import { supabase } from './SupabaseClient';
import { getAvatarUrls } from './Avatars';
import type { Classroom } from './Classrooms';

export type LeaderboardPeriod = 'weekly' | 'overall';

type RankingRow = {
  student_id?: string | null;
  name?: string | null;
  overall?: number | null;
  rating?: number | null;
};

export async function getRankings(period: LeaderboardPeriod = 'overall') {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('No session');
  const weekly = period === 'weekly';
  const path = weekly ? '/leaderboards/weekly' : '/leaderboards/all/elo';
  const response = await fetch(`${getApiUrl()}${path}`, {
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
  if (!response.ok) throw new Error('Failed to fetch rankings');
  const data = await response.json();
  const rankings: RankingRow[] = weekly ? data.rankings : data;
  const classroom: Classroom | null = weekly ? data.classroom : null;
  const rows = rankings.filter(({ name, overall, rating }) => {
    const normalizedName = name?.trim().toLowerCase();
    return Boolean(normalizedName && normalizedName !== 'unknown student')
      && Number.isFinite(overall ?? rating);
  });
  // The existing overall endpoint returns scores in ascending order.
  if (!weekly) rows.reverse();

  let avatars: Record<string, string> = {};
  let photosUnavailable = false;
  try {
    avatars = await getAvatarUrls(rows.map(row => row.student_id ?? ''));
  } catch {
    photosUnavailable = true;
  }
  return {
    classroom, photosUnavailable,
    rankings: rows.map((row, index) => ({
      userId: row.student_id ?? null, rank: index + 1, name: row.name!.trim(),
      rating: (row.overall ?? row.rating)!,
      avatarUrl: avatars[row.student_id ?? ''] ?? null,
      isYou: row.student_id === session.user.id,
    })),
  };
}
