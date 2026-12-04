import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import { getCurrentUser, saveLessonsCompleted } from '@/api/User';
import { uploadAvatar } from '@/api/Avatars';
import { updateLeaderboardName } from '@/api/LeaderboardName';
import { readStoredUserId, supabase } from '@/api/SupabaseClient';
import { onCompletionSaved } from '@/utils/pendingCompletion';
import { clearGuestData, readGuestProgress, recordGuestLessons } from '@/utils/guestProgress';

interface UserData {
  userId: string;
  avatarUrl: string | null;
  name: string;
  leaderboardName: string | null;
  email: string;
  joinDate: string;
  totalPuzzlesSolved: string;
  overallRating: string;
  /** Lessons finished on the roadmap, in order; the next one is unlocked. */
  lessonsCompleted: number;
}

interface UserContextType {
  authUserId: string | null;
  authReady: boolean;
  /** Signed in from the session saved on this device, but it couldn't be refreshed: no network. */
  authOffline: boolean;
  /** Playing without an account: progress stays on this device, and blitz, the shop and classes are locked. */
  isGuest: boolean;
  userData: UserData;
  loadUser: () => Promise<void>;
  updateUserData: (updates: Partial<UserData>) => void;
  saveAvatar: (base64: string, userId: string) => Promise<void>;
  saveLeaderboardName: (nickname: string | null, userId: string) => Promise<void>;
  /** Records that the first `lessonsCompleted` lessons are finished (never lowers it) and saves it. */
  saveLessonProgress: (lessonsCompleted: number) => Promise<void>;
}

const UserContext = createContext<UserContextType | undefined>(undefined);

/** Shown for a player who chose "Continue without an account". */
export const GUEST_NAME = 'Guest';

const emptyUser: UserData = {
    userId: '',
    avatarUrl: null,
    name: 'Loading...',
    leaderboardName: null,
    email: 'Loading...',
    joinDate: 'Loading...',
    totalPuzzlesSolved: 'Loading...',
    overallRating: 'Loading...',
    lessonsCompleted: 0,
};

export function UserProvider({ children }: { children: React.ReactNode }) {
  const [authState, setAuthState] = useState<{ userId: string | null; ready: boolean; offline: boolean; guest: boolean }>(
    { userId: null, ready: false, offline: false, guest: false });
  const [userData, setUserData] = useState<UserData>(emptyUser);
  const requestVersion = useRef(0);
  const currentUserId = useRef<string | null>(null);
  // An anonymous Supabase session ("Continue without an account"): it has no Users row to load.
  const isGuest = useRef(false);

  const formatFullDate = (timestamp: string) => {
    return new Date(timestamp).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  const loadUser = useCallback(async () => {
    const version = ++requestVersion.current;
    if (isGuest.current) {
      // A guest has no profile on the server; their rating and count are kept on this device.
      const guestId = currentUserId.current;
      if (!guestId) return;
      const progress = await readGuestProgress(guestId);
      if (version !== requestVersion.current) return;
      setUserData(previous => previous.userId !== guestId ? previous : {
        ...previous,
        overallRating: String(progress.rating),
        totalPuzzlesSolved: String(progress.puzzlesCompleted),
        lessonsCompleted: Math.max(previous.lessonsCompleted, progress.lessonsCompleted),
      });
      return;
    }
    try {
      const data = await getCurrentUser();
      if (version !== requestVersion.current) return;
      setUserData(previous => ({
        userId: data.user_id,
        avatarUrl: data.avatar_url === undefined && previous.userId === data.user_id
          ? previous.avatarUrl : data.avatar_url ?? null,
        name: data.name,
        leaderboardName: data.leaderboard_name ?? null,
        email: data.email,
        joinDate: formatFullDate(data.created_at),
        totalPuzzlesSolved: data.puzzles_completed,
        overallRating: data.rating,
        lessonsCompleted: Math.max(
          previous.userId === data.user_id ? previous.lessonsCompleted : 0,
          Number.isInteger(data.lessons_completed) ? data.lessons_completed : 0,
        ),
      }));
    } catch (error) {
      console.log('Error loading user:', error);
    }
  }, []);

  useEffect(() => {
    let pendingLoad: ReturnType<typeof setTimeout> | undefined;
    let offline = false;
    // Bumped on every auth event, so a slow storage read can't overrule a newer event.
    let authEvent = 0;
    const scheduleLoad = () => {
      clearTimeout(pendingLoad);
      // Leave the auth callback before making further Supabase requests.
      pendingLoad = setTimeout(() => { void loadUser(); }, 0);
    };
    const show = (id: string | null, isOffline: boolean, guest = false) => {
      // A guest who signs out, signs up or signs in leaves their device-only progress behind for good
      // (an anonymous account can't be signed back into), so delete it rather than orphan it.
      const previousId = currentUserId.current;
      if (isGuest.current && previousId && previousId !== id) void clearGuestData(previousId);
      currentUserId.current = id;
      isGuest.current = guest;
      offline = isOffline;
      setAuthState({ userId: id, ready: true, offline: isOffline, guest });
      requestVersion.current += 1;
      setUserData(guest && id ? { ...emptyUser, userId: id, name: GUEST_NAME } : emptyUser);
      clearTimeout(pendingLoad);
      if (id && !isOffline) scheduleLoad();
    };
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      const thisEvent = ++authEvent;
      const id = session?.user.id ?? null;
      const guest = session?.user.is_anonymous === true;
      if (event === 'INITIAL_SESSION' && !id) {
        // Offline with an expired access token, supabase-js reports no session but keeps the saved
        // one to refresh later. Stay signed in as that player instead of signing them out.
        void readStoredUserId().then(stored => {
          if (thisEvent === authEvent) show(stored, stored !== null);
        }, () => {
          if (thisEvent === authEvent) show(null, false);
        });
        return;
      }
      if (currentUserId.current === id && event !== 'INITIAL_SESSION') {
        // Back online: the saved session refreshed for the same player.
        if (offline && id) {
          if (guest) {
            show(id, false, true);
            return;
          }
          offline = false;
          setAuthState({ userId: id, ready: true, offline: false, guest: false });
          scheduleLoad();
        }
        return;
      }
      show(id, false, guest);
    });
    return () => {
      subscription.unsubscribe();
      clearTimeout(pendingLoad);
      requestVersion.current += 1;
    };
  }, [loadUser]);

  // A saved puzzle returns the new rating and count, so show them without reloading the profile.
  useEffect(() => onCompletionSaved(saved => {
    if (currentUserId.current !== saved.userId) return;
    if (saved.rating === undefined && saved.puzzlesCompleted === undefined) return;
    requestVersion.current += 1;
    setUserData(previous => previous.userId !== saved.userId ? previous : {
      ...previous,
      ...(saved.rating !== undefined ? { overallRating: String(saved.rating) } : {}),
      ...(saved.puzzlesCompleted !== undefined ? { totalPuzzlesSolved: String(saved.puzzlesCompleted) } : {}),
    });
  }), []);

  const updateUserData = useCallback((updates: Partial<UserData>) => {
    requestVersion.current += 1;
    setUserData((prev) => ({ ...prev, ...updates }));
  }, []);

  const saveAvatar = useCallback(async (base64: string, userId: string) => {
    const avatarUrl = await uploadAvatar(base64, userId);
    if (currentUserId.current !== userId) return;
    requestVersion.current += 1;
    setUserData(previous => previous.userId === userId ? { ...previous, avatarUrl } : previous);
  }, []);

  const saveLeaderboardName = useCallback(async (nickname: string | null, userId: string) => {
    const leaderboardName = await updateLeaderboardName(userId, nickname);
    if (currentUserId.current !== userId) return;
    requestVersion.current += 1;
    setUserData(previous => previous.userId === userId ? { ...previous, leaderboardName } : previous);
  }, []);

  const saveLessonProgress = useCallback(async (lessonsCompleted: number) => {
    const userId = currentUserId.current;
    if (!userId || !Number.isInteger(lessonsCompleted) || lessonsCompleted < 0) return;
    // Unlock right away; the save happens behind it.
    setUserData(previous => previous.userId !== userId ? previous : {
      ...previous,
      lessonsCompleted: Math.max(previous.lessonsCompleted, lessonsCompleted),
    });
    try {
      const saved = isGuest.current
        ? await recordGuestLessons(userId, lessonsCompleted)
        : await saveLessonsCompleted(lessonsCompleted);
      if (currentUserId.current !== userId) return;
      setUserData(previous => previous.userId !== userId ? previous : {
        ...previous,
        lessonsCompleted: Math.max(previous.lessonsCompleted, saved),
      });
    } catch (error) {
      console.warn('Could not save lesson progress:', error);
    }
  }, []);

  return (
    <UserContext.Provider value={{ authUserId: authState.userId, authReady: authState.ready, authOffline: authState.offline, isGuest: authState.guest, userData, loadUser, updateUserData, saveAvatar, saveLeaderboardName, saveLessonProgress }}>
      {children}
    </UserContext.Provider>
  );
}

export function useUser() {
  const context = useContext(UserContext);
  if (context === undefined) {
    throw new Error('useUser must be used within a UserProvider');
  }
  return context;
}
