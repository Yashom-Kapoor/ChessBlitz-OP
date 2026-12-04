import Avatar from '@/components/Avatar';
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
import { View, Text, ScrollView, TouchableOpacity, TextInput, StyleSheet, Switch, RefreshControl, Platform, ActivityIndicator, Alert } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { supabase } from '@/api/SupabaseClient';
import { useIsTablet } from '@/hooks/useIsTablet';
import { waitForPendingCompletion } from '@/utils/pendingCompletion';
import { DANGER_BUTTON } from '@/constants/Colors';
import HomeIcon from '@/components/home/HomeIcon';
import ChunkyButton from '@/components/ui/ChunkyButton';
import type { Theme } from '@/constants/Themes';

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

  const localStyles = StyleSheet.create({
    header: {
      alignItems: 'center',
      paddingVertical: 20,
    },
    avatarContainer: {
      alignItems: 'center',
      gap: 10,
      marginBottom: isTablet ? 30 : 15,
    },
    editButton: {
      marginTop: 10,
    },
    generalInfoBox: {
      marginTop: 16,
    },
    infoRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 16,
    },
    icon: {
      marginRight: 12,
    },
    infoContent: {
      flex: 1,
    },
    infoValue: {
      color: theme.primaryText,
    },
    input: {
      color: theme.primaryText,
      borderBottomWidth: 1,
      borderBottomColor: theme.buttonShadow,
      paddingVertical: 4,
    },
    divider: {
      height: 1,
      backgroundColor: `${theme.primaryText}20`,
      marginVertical: 20,
    },
    statsRow: {
      flexDirection: 'row',
      justifyContent: 'space-around',
      alignItems: 'center',
      marginBottom: 20,
    },
    statItem: {
      alignItems: 'center',
      flex: 1,
    },
    statDivider: {
      width: 1,
      height: 60,
      backgroundColor: theme.buttonShadow,
    },
    statValue: {
      color: theme.primaryText,
      marginTop: 8,
    },
    statLabel: {
      color: `${theme.primaryText}60`,
      marginTop: 4,
      textAlign: 'center',
    },
    bottomSpacing: {
      height: 30,
    },
    notificationsBox: {
      marginTop: 24,
    },
    notificationsTitle: {
      marginBottom: isTablet ? 16 : 12,
    },
    notificationRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginVertical: 6,
    },
    notificationLabel: {
      color: theme.primaryText,
    },
        // --- Enroll / Unenroll box ---
    enrollBox: {
      marginTop: 24,
    },
        logoutContainer: {
      marginTop: 24,
      alignItems: 'center',
    },
    logoutButton: {
      alignSelf: 'stretch',
    },

  });

  return (
    <GestureHandlerRootView style={styles.contentContainer}>
      <ThemeBackground>
        <ScrollView 
          // The solid header floats over the top, so the content starts just below it.
          contentContainerStyle={[styles.scrollContainer, { marginTop: 0, paddingTop: headerHeight + (isTablet ? 30 : 20) }]}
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
          {/* Header Section */}
          <View style={localStyles.header}>
            {isGuest ? (
              <View style={localStyles.avatarContainer}>
                <Avatar name={userData.name} uri={null} size={isTablet ? 120 : 100} />
              </View>
            ) : (<>
            <TouchableOpacity style={localStyles.avatarContainer} onPress={handleChangePhoto}
              disabled={uploadingPhoto || !userData.userId} accessibilityRole="button"
              accessibilityLabel="Change profile photo"
              accessibilityState={{ disabled: uploadingPhoto || !userData.userId, busy: uploadingPhoto }}>
              <Avatar name={userData.name} uri={userData.avatarUrl} size={isTablet ? 120 : 100} />
              {uploadingPhoto && <ActivityIndicator color={theme.primaryText} />}
              <Text style={[styles.b, { color: theme.primaryText }]}>
                {uploadingPhoto ? 'Updating photo…' : 'Change photo'}
              </Text>
            </TouchableOpacity>
            <ChunkyButton size="sm" color={theme.panel} textColor={theme.primaryText}
              title={isEditing ? 'Save' : 'Edit Profile'} style={localStyles.editButton}
              onPress={() => setIsEditing(!isEditing)} />
            </>)}
          </View>

          {isGuest && (
            <InfoBox theme={theme} isTablet={isTablet}>
              <GuestLocked compact
                message="You're playing as a guest. Your progress stays on this device. Create an account to keep it safe, earn blitz and join a class." />
            </InfoBox>
          )}

          {/* General Information Box */}
          <InfoBox style={localStyles.generalInfoBox} theme={theme} isTablet={isTablet}>
            <Text
              style={[
                styles.h2,
                { color: theme.primaryText, marginBottom: isTablet ? 20 : 15 },
              ]}
            >
              General Information
            </Text>

            <View style={localStyles.infoRow}>
              <View style={localStyles.icon}><HomeIcon name="person" size={iconSize} color={theme.primaryText} /></View>
              <View style={localStyles.infoContent}>
                <Text style={[styles.h6, { color: `${theme.primaryText}60` }]}>Name</Text>
                {isEditing ? (
                  <TextInput
                    style={[styles.h5, localStyles.input]}
                    value={userData.name}
                    onChangeText={(text) => updateUserData({ name: text })}
                  />
                ) : (
                  <Text style={[styles.h5, localStyles.infoValue]}>{userData.name}</Text>
                )}
              </View>
            </View>

            {!isGuest && <View style={localStyles.infoRow}>
              <View style={localStyles.icon}><HomeIcon name="mail" size={iconSize} color={theme.primaryText} /></View>
              <View style={localStyles.infoContent}>
                <Text style={[styles.h6, { color: `${theme.primaryText}60` }]}>Email</Text>
                {isEditing ? (
                  <TextInput
                    style={[styles.h5, localStyles.input]}
                    value={userData.email}
                    onChangeText={(text) => updateUserData({ email: text })}
                    keyboardType="email-address"
                  />
                ) : (
                  <Text style={[styles.h5, localStyles.infoValue]}>{userData.email}</Text>
                )}
              </View>
            </View>}

            <View style={localStyles.divider} />

            {/* With no Member Since row below, a guest's stats close the card. */}
            <View style={[localStyles.statsRow, isGuest && { marginBottom: 0 }]}>
              <View style={localStyles.statItem}>
                <HomeIcon name="knight" size={statIconSize} color={theme.primaryText} />
                <Text style={[styles.h2, localStyles.statValue]}>{userData.overallRating}</Text>
                <Text style={[styles.h6, localStyles.statLabel]}>Overall Rating</Text>
              </View>
              <View style={localStyles.statDivider} />
              <View style={localStyles.statItem}>
                <HomeIcon name="puzzles" size={statIconSize} color={theme.primaryText} />
                <Text style={[styles.h2, localStyles.statValue]}>
                  {userData.totalPuzzlesSolved}
                </Text>
                <Text style={[styles.h6, localStyles.statLabel]}>Puzzles Solved</Text>
              </View>
            </View>

            {!isGuest && <View style={localStyles.infoContent}>
              <Text style={[styles.h6, { color: `${theme.primaryText}60` }]}>Member Since</Text>
              <Text style={[styles.h5, localStyles.infoValue]}>{userData.joinDate}</Text>
            </View>}
          </InfoBox>

          {!isGuest && <InfoBox style={localStyles.generalInfoBox} theme={theme} isTablet={isTablet}>
            <LeaderboardName key={authUserId ?? 'signed-out'} isTablet={isTablet} />
          </InfoBox>}

          {/* Notifications Box */}
          <InfoBox style={localStyles.notificationsBox} theme={theme} isTablet={isTablet}>
            <Text
              style={[
                styles.h2,
                localStyles.notificationsTitle,
                { color: theme.primaryText },
              ]}
            >
              Notifications
            </Text>

            <View style={localStyles.notificationRow}>
              <Text style={[styles.b, localStyles.notificationLabel]}>Lesson Reminders</Text>
              <Switch
                value={notifications.lessonReminders}
                trackColor={{ true: theme.accent }}
                onValueChange={() => toggleNotification('lessonReminders')}
              />
            </View>

            <View style={localStyles.notificationRow}>
              <Text style={[styles.b, localStyles.notificationLabel]}>New Puzzles</Text>
              <Switch
                value={notifications.newPuzzles}
                trackColor={{ true: theme.accent }}
                onValueChange={() => toggleNotification('newPuzzles')}
              />
            </View>

            <View style={localStyles.notificationRow}>
              <Text style={[styles.b, localStyles.notificationLabel]}>New Lessons</Text>
              <Switch
                value={notifications.newLessons}
                trackColor={{ true: theme.accent }}
                onValueChange={() => toggleNotification('newLessons')}
              />
            </View>
          </InfoBox>

          {/* Enroll / Unenroll Box */}
          {!isGuest && <InfoBox style={localStyles.enrollBox} theme={theme} isTablet={isTablet}>
            <ClassroomMembership isTablet={isTablet} refreshKey={classroomRefreshKey} />
          </InfoBox>}
          
          {/* Log Out Button */}
          <View style={localStyles.logoutContainer}>
            <ChunkyButton title={loggingOut ? 'Logging out…' : 'Log Out'} accessibilityLabel="Log out"
              onPress={handleLogout} disabled={loggingOut} color={DANGER_BUTTON}
              style={localStyles.logoutButton} />
          </View>

          <View style={localStyles.bottomSpacing} />
        </ScrollView>
      </ThemeBackground>
    </GestureHandlerRootView>
  );
}
