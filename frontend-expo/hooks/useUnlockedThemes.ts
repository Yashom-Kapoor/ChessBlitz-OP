import { DEFAULT_UNLOCKED_THEMES } from '@/constants/PuzzleThemes';
import { useShop } from '@/context/ShopContext';

export function useUnlockedThemes(): readonly string[] {
  return useShop().inventory?.unlocked_themes ?? DEFAULT_UNLOCKED_THEMES;
}
