import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import { getCurrentUser } from '@/api/User';
import { uploadAvatar } from '@/api/Avatars';
import { updateLeaderboardName } from '@/api/LeaderboardName';
import { readStoredUserId, supabase } from '@/api/SupabaseClient';
import { onCompletionSaved } from '@/utils/pendingCompletion';

interface UserData {
  userId: string;
  avatarUrl: string | null;
  name: string;
  leaderboardName: string | null;
  email: string;
  joinDate: string;
  totalPuzzlesSolved: string;
  overallRating: string;
}

interface UserContextType {
  authUserId: string | null;
  authReady: boolean;
  /** Signed in from the session saved on this device, but it couldn't be refreshed: no network. */
  authOffline: boolean;
  userData: UserData;
  loadUser: () => Promise<void>;
  updateUserData: (updates: Partial<UserData>) => void;
  saveAvatar: (base64: string, userId: string) => Promise<void>;
  saveLeaderboardName: (nickname: string | null, userId: string) => Promise<void>;
}

const UserContext = createContext<UserContextType | undefined>(undefined);

const emptyUser: UserData = {
    userId: '',
    avatarUrl: null,
    name: 'Loading...',
    leaderboardName: null,
    email: 'Loading...',
    joinDate: 'Loading...',
    totalPuzzlesSolved: 'Loading...',
    overallRating: 'Loading...',
};

export function UserProvider({ children }: { children: React.ReactNode }) {
  const [authState, setAuthState] = useState<{ userId: string | null; ready: boolean; offline: boolean }>(
    { userId: null, ready: false, offline: false });
  const [userData, setUserData] = useState<UserData>(emptyUser);
  const requestVersion = useRef(0);
  const currentUserId = useRef<string | null>(null);

  const formatFullDate = (timestamp: string) => {
    return new Date(timestamp).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  const loadUser = useCallback(async () => {
    const version = ++requestVersion.current;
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
    const show = (id: string | null, isOffline: boolean) => {
      currentUserId.current = id;
      offline = isOffline;
      setAuthState({ userId: id, ready: true, offline: isOffline });
      requestVersion.current += 1;
      setUserData(emptyUser);
      clearTimeout(pendingLoad);
      if (id && !isOffline) scheduleLoad();
    };
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      const thisEvent = ++authEvent;
      const id = session?.user.id ?? null;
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
          offline = false;
          setAuthState({ userId: id, ready: true, offline: false });
          scheduleLoad();
        }
        return;
      }
      show(id, false);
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

  return (
    <UserContext.Provider value={{ authUserId: authState.userId, authReady: authState.ready, authOffline: authState.offline, userData, loadUser, updateUserData, saveAvatar, saveLeaderboardName }}>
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
