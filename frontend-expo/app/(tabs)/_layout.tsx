import { useCallback, useState } from 'react';
import { View } from 'react-native';
import IpadPagesBar from '@/components/IpadPagesBar';
import TopBar from '@/components/TopBar';
import { useFocusEffect } from 'expo-router';
import { useUser } from '@/context/UserContext';
import { useShop } from '@/context/ShopContext';
import { useIsTablet } from '@/hooks/useIsTablet';
import { isCompletionPending, waitForPendingCompletion } from '@/utils/pendingCompletion';

// Fallbacks and redirects inside the tabs land on Home.
export const unstable_settings = { initialRouteName: 'home' };

export default function TabLayout() {
  const isTablet = useIsTablet();
  const { loadUser } = useUser();
  const { loadShop, loadPrices } = useShop();

  const [statsUpdating, setStatsUpdating] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      // A just-solved puzzle may still be saving: show spinners, not the old blitz and elo, until it's in.
      // The save hands back the new Elo (UserContext applies it), so the spinners stop when it
      // finishes and the profile and shop refresh in the background.
      if (isCompletionPending()) setStatsUpdating(true);
      void waitForPendingCompletion()
        .then(() => {
          if (active) setStatsUpdating(false);
          return Promise.all([loadUser(), loadShop()]);
        })
        .catch(() => undefined)
        .finally(() => { if (active) setStatsUpdating(false); });
      loadPrices();
      return () => { active = false; };
    }, [loadUser, loadShop, loadPrices])
  );

  return (
    <View style={{ flex: 1 }}>
      <TopBar updating={statsUpdating} />
      <IpadPagesBar compact={!isTablet} />
    </View>
  );
}
