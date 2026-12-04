import Avatar from '@/components/Avatar';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import ClassroomMembership from '@/components/profile/ClassroomMembership';
import GuestLocked from '@/components/GuestLocked';
import LeaderboardName from '@/components/profile/LeaderboardName';
import { chooseProfilePhoto } from '@/utils/profilePhoto';
import ThemeBackground from '@/components/ThemeBackground';
import GlobalStyle from '@/context/GlobalStyle';
import { useTheme } from '@/context/ThemeContext';
import { useUser } from '@/context/UserContext';
import { useFocusEffect, useRouter } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, Text, ScrollView, TouchableOpacity, TextInput, StyleSheet, Switch, RefreshControl, Platform, ActivityIndicator, Alert, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { supabase } from '@/api/SupabaseClient';
import { useIsTablet } from '@/hooks/useIsTablet';
import { waitForPendingCompletion } from '@/utils/pendingCompletion';
import { DANGER_BUTTON } from '@/constants/Colors';
import HomeIcon, { type HomeIconName } from '@/components/home/HomeIcon';
import type { Theme } from '@/constants/Themes';

function SectionLabel({
  icon,
  label,
  size,
  color,
  textStyle,
  style,
}: {
  icon: HomeIconName;
  label: string;
  size: number;
  color: string;
  textStyle: StyleProp<TextStyle>;
  style: StyleProp<ViewStyle>;
}) {
  return (
    <View style={style}>
      <HomeIcon name={icon} size={size} color={color} />
      <Text style={[textStyle, { color }]}>{label}</Text>
    </View>
  );
}

function StatCard({
  label,
  icon,
  value,
  theme,
  isTablet,
  labelStyle,
  valueStyle,
  cardStyle,
  rowStyle,
  iconSize,
  muted,
  accent,
}: {
  label: string;
  icon: HomeIconName;
  value: React.ReactNode;
  theme: Theme;
  isTablet: boolean;
  labelStyle: StyleProp<TextStyle>;
  valueStyle: StyleProp<TextStyle>;
  cardStyle: StyleProp<ViewStyle>;
  rowStyle: StyleProp<ViewStyle>;
  iconSize: number;
  muted: string;
  accent: string;
}) {
  return (
    <InfoBox style={cardStyle} theme={theme} isTablet={isTablet}>
      <Text style={[labelStyle, { color: muted, textAlign: 'center' }]}>{label}</Text>
      <View style={rowStyle}>
        <HomeIcon name={icon} size={iconSize} color={accent} />
        <Text style={[valueStyle, { color: accent }]}>{value}</Text>
      </View>
    </InfoBox>
  );
}

const InfoBox = ({
  children,
  style,
  theme,
  isTablet,
}: {
  children: React.ReactNode;
  style?: any;
  theme: Theme;
  isTablet: boolean;
}) => {
  return (
    <View
      style={[
        style,
        // A card: the theme panel, radius 30 (DESIGN.md → Cards).
        { borderRadius: 30, padding: isTablet ? 30 : 20, backgroundColor: theme.panel },
      ]}
    >
      {children}
    </View>
  );
};

export default function ProfileScreen() {
  const { theme } = useTheme();
  const isTablet = useIsTablet();
  const styles = GlobalStyle(theme, isTablet);
  const router = useRouter();
  const headerHeight = useHeaderHeight();
  const { authUserId, userData, isGuest, loadUser, updateUserData, saveAvatar } = useUser();
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const photoBusy = useRef(false);

  const handleChangePhoto = async () => {
    if (photoBusy.current || !userData.userId) return;
    photoBusy.current = true;
    setUploadingPhoto(true);
    try {
      const photo = await chooseProfilePhoto();
      if (photo !== null) await saveAvatar(photo, userData.userId);
    } catch (error) {
      Alert.alert('Could not update photo', error instanceof Error
        ? error.message : 'Please try again with another image.');
    } finally {
      photoBusy.current = false;
      setUploadingPhoto(false);
    }
  };

  const refreshColor = theme.primaryText;
  const refreshOffset = 20;
  const [tintColor, setTintColor] = useState<string | undefined>(
    Platform.select({
      ios: undefined,
      android: refreshColor,
    }),
  );
  const [progressViewOffset, setProgressViewOffset] = useState(
    Platform.select({
      ios: 0,
      android: refreshOffset,
    }) ?? refreshOffset,
  );

  useEffect(() => {
    if (Platform.OS !== 'ios') {
      setTintColor(refreshColor);
      return;
    }

    let raf2: number | undefined;

    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setTintColor(refreshColor));
    });

    return () => {
      cancelAnimationFrame(raf1);
      if (raf2 !== undefined) {
        cancelAnimationFrame(raf2);
      }
    };
  }, [refreshColor]);

  useEffect(() => {
    if (Platform.OS !== 'ios') {
      setProgressViewOffset(refreshOffset);
      return;
    }

    let raf2: number | undefined;

    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setProgressViewOffset(refreshOffset));
    });

    return () => {
      cancelAnimationFrame(raf1);
      if (raf2 !== undefined) {
        cancelAnimationFrame(raf2);
      }
    };
  }, [refreshOffset]);

  const [refreshing, setRefreshing] = useState(false);
  const [classroomRefreshKey, setClassroomRefreshKey] = useState(0);
  const [loggingOut, setLoggingOut] = useState(false);
  const logoutBusy = useRef(false);

  useFocusEffect(useCallback(() => {
    void waitForPendingCompletion().then(() => loadUser());
  }, [loadUser]));

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    setClassroomRefreshKey(key => key + 1);
    try {
      await loadUser();
    } catch (error) {
      console.log('Error refreshing user:', error);
    } finally {
      setRefreshing(false);
    }
  }, [loadUser]);

  const logOut = async () => {
    if (logoutBusy.current) return;
    logoutBusy.current = true;
    setLoggingOut(true);
    try {
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      if (error) throw error;
      // The root auth guard removes signed-in routes and returns to the welcome screen.
    } catch (error) {
      Alert.alert('Could not log out', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      logoutBusy.current = false;
      setLoggingOut(false);
    }
  };

  // A guest can't sign back in to the same guest account, so signing out loses their progress
  // (UserContext deletes it from the device); say so first.
  const handleLogout = () => {
    if (!isGuest) return void logOut();
    Alert.alert('Log out of guest mode?', 'This deletes your guest progress on this device.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log Out', style: 'destructive', onPress: () => void logOut() },
    ]);
  };

  const [isEditing, setIsEditing] = useState(false);
  const iconSize = isTablet ? 30 : 24;
  const statIconSize = isTablet ? 36 : 30;

  const [notifications, setNotifications] = useState({
  lessonReminders: true,
  newPuzzles: true,
  newLessons: true,
  });

  const toggleNotification = (key: 'lessonReminders' | 'newPuzzles' | 'newLessons') => {
    setNotifications(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const gap = isTablet ? 30 : 20;
  const muted = `${theme.primaryText}99`;

  const localStyles = StyleSheet.create({
    header: { flexDirection: 'row', alignItems: 'center', gap, marginBottom: gap },
    avatarBusy: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
    headerText: { flex: 1, gap: 4 },
    input: {
      color: theme.primaryText,
      borderBottomWidth: 1,
      borderBottomColor: theme.buttonShadow,
      paddingVertical: 4,
    },
    gear: { padding: 6 },
    section: { marginTop: gap },
    sectionLabel: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: isTablet ? 16 : 12, marginLeft: 10 },
    statsRow: { flexDirection: 'row', gap },
    statCard: { flex: 1, alignItems: 'center', gap: isTablet ? 16 : 12 },
    statRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    notificationRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: 6 },
    signOut: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: gap + 10, marginLeft: 10, alignSelf: 'flex-start' },
    bottomSpacing: { height: 30 },
  });

  const avatarSize = isTablet ? 120 : 100;

  return (
    <GestureHandlerRootView style={styles.contentContainer}>
      <ThemeBackground>
        <ScrollView
          // The solid header floats over the top, so the content starts just below it.
          contentContainerStyle={[styles.scrollContainer, { marginTop: 0, paddingTop: headerHeight + gap }]}
          scrollIndicatorInsets={{ top: headerHeight }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={tintColor}
              progressViewOffset={progressViewOffset}
            />
          }
        >
          {/* Header: avatar · name + email · gear (edit) */}
          <View style={localStyles.header}>
            {isGuest ? (
              <Avatar name={userData.name} uri={null} size={avatarSize} />
            ) : (
              <TouchableOpacity onPress={handleChangePhoto}
                disabled={uploadingPhoto || !userData.userId} accessibilityRole="button"
                accessibilityLabel="Change profile photo"
                accessibilityState={{ disabled: uploadingPhoto || !userData.userId, busy: uploadingPhoto }}>
                <Avatar name={userData.name} uri={userData.avatarUrl} size={avatarSize} />
                {uploadingPhoto && <View style={localStyles.avatarBusy}>
                  <ActivityIndicator color={theme.primaryText} />
                </View>}
              </TouchableOpacity>
            )}
            <View style={localStyles.headerText}>
              {isEditing ? (<>
                <TextInput accessibilityLabel="Name" style={[styles.h4, localStyles.input]}
                  value={userData.name} onChangeText={(text) => updateUserData({ name: text })} />
                <TextInput accessibilityLabel="Email" style={[styles.b, localStyles.input]}
                  value={userData.email} onChangeText={(text) => updateUserData({ email: text })}
                  keyboardType="email-address" autoCapitalize="none" />
              </>) : (<>
                <Text numberOfLines={2} style={[styles.h1, { color: theme.primaryText }]}>{userData.name}</Text>
                {!isGuest && <Text numberOfLines={1} style={[styles.b, { color: muted }]}>{userData.email}</Text>}
              </>)}
            </View>
            {!isGuest && (
              <TouchableOpacity style={localStyles.gear} onPress={() => setIsEditing(!isEditing)}
                accessibilityRole="button" accessibilityLabel={isEditing ? 'Save profile' : 'Edit profile'}>
                <HomeIcon name={isEditing ? 'check' : 'settings'} size={iconSize + 4} color={theme.primaryText} />
              </TouchableOpacity>
            )}
          </View>

          {isGuest && (
            <InfoBox theme={theme} isTablet={isTablet}>
              <GuestLocked compact
                message="You're playing as a guest. Your progress stays on this device. Create an account to keep it safe, earn blitz and join a class." />
            </InfoBox>
          )}

          <View style={localStyles.section}>
            <SectionLabel icon="medal" label="My Progress" size={iconSize} color={theme.primaryText}
              textStyle={styles.h4} style={localStyles.sectionLabel} />
            <View style={localStyles.statsRow}>
              <StatCard label="Overall rating" icon="trophy" value={userData.overallRating}
                theme={theme} isTablet={isTablet} labelStyle={styles.h6} valueStyle={styles.h1}
                cardStyle={localStyles.statCard} rowStyle={localStyles.statRow}
                iconSize={statIconSize} muted={muted} accent={theme.accent} />
              <StatCard label="Puzzles solved" icon="puzzles" value={userData.totalPuzzlesSolved}
                theme={theme} isTablet={isTablet} labelStyle={styles.h6} valueStyle={styles.h1}
                cardStyle={localStyles.statCard} rowStyle={localStyles.statRow}
                iconSize={statIconSize} muted={muted} accent={theme.accent} />
            </View>
          </View>

          <View style={localStyles.section}>
            <SectionLabel icon="bell" label="Notifications" size={iconSize} color={theme.primaryText}
              textStyle={styles.h4} style={localStyles.sectionLabel} />
            <InfoBox theme={theme} isTablet={isTablet}>
              {([
                ['lessonReminders', 'Lesson Reminders'],
                ['newPuzzles', 'New Puzzles'],
                ['newLessons', 'New Lessons'],
              ] as const).map(([key, label]) => (
                <View key={key} style={localStyles.notificationRow}>
                  <Text style={[styles.b, { color: theme.primaryText }]}>{label}</Text>
                  <Switch value={notifications[key]} trackColor={{ true: theme.accent }}
                    onValueChange={() => toggleNotification(key)} />
                </View>
              ))}
            </InfoBox>
          </View>

          {!isGuest && <View style={localStyles.section}>
            <SectionLabel icon="person" label="Leaderboard name" size={iconSize} color={theme.primaryText}
              textStyle={styles.h4} style={localStyles.sectionLabel} />
            <InfoBox theme={theme} isTablet={isTablet}>
              <LeaderboardName key={authUserId ?? 'signed-out'} isTablet={isTablet} />
            </InfoBox>
          </View>}

          {!isGuest && <View style={localStyles.section}>
            <SectionLabel icon="classroom" label="Classroom" size={iconSize} color={theme.primaryText}
              textStyle={styles.h4} style={localStyles.sectionLabel} />
            <InfoBox theme={theme} isTablet={isTablet}>
              <ClassroomMembership isTablet={isTablet} refreshKey={classroomRefreshKey} />
            </InfoBox>
          </View>}

          {/* Sign out: a flat red row, not a chunky button (DESIGN.md). */}
          <TouchableOpacity style={[localStyles.signOut, loggingOut && { opacity: 0.5 }]}
            onPress={handleLogout} disabled={loggingOut}
            accessibilityRole="button" accessibilityLabel="Log out">
            <HomeIcon name="signOut" size={iconSize} color={DANGER_BUTTON} />
            <Text style={[styles.h4, { color: DANGER_BUTTON }]}>{loggingOut ? 'Signing out…' : 'Sign out'}</Text>
          </TouchableOpacity>

          <View style={localStyles.bottomSpacing} />
        </ScrollView>
      </ThemeBackground>
    </GestureHandlerRootView>
  );
}
