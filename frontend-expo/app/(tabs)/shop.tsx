import React, { useCallback, useRef, useState } from "react";
import { Alert, ImageBackground, ScrollView, StyleSheet, View, Text, useWindowDimensions } from "react-native";
import { CheckerPreview } from "@/components/CheckerPreview";
import { useTheme } from "@/context/ThemeContext";
import { useShop } from "@/context/ShopContext";
import { Themes, ArtThemes } from "@/constants/Themes";
import { SHOP_PURPLE } from "@/constants/Colors";
import { themeBackground } from "@/components/ThemeBackground";
import { useFocusEffect } from "expo-router";
import GlobalStyle from "@/context/GlobalStyle";
import camelToTitle from "@/utils/CamelToTitle";
import { buyItem } from "@/api/HandleShop";
import SelectionRing from "@/components/SelectionRing";
import TabPage, { pagePadding } from "@/components/TabPage";
import ChunkyButton from "@/components/ui/ChunkyButton";
import SegmentedToggle from "@/components/ui/SegmentedToggle";
import HomeIcon from "@/components/home/HomeIcon";
import { useIsTablet } from '@/hooks/useIsTablet';
import { useUser } from '@/context/UserContext';
import GuestLocked from '@/components/GuestLocked';

/** Every box in the app is radius 30 (DESIGN.md → Shapes). */
const TILE_RADIUS = 30;
const SHOP_PAGES = ['Board Themes', 'Piece Themes'] as const;

// A guest has no blitz to spend: the shop asks them to create an account instead.
export default function ShopScreen() {
  const { isGuest } = useUser();
  if (isGuest) {
    return (
      <TabPage tab="shop" contentStyle={{ flexGrow: 1, justifyContent: 'center' }}>
        <GuestLocked message="Create an account to earn blitz and unlock themes." />
      </TabPage>
    );
  }
  return <ShopContent />;
}

/**
 * The theme shop. Each theme is a chunky tile in its own colour: its name, a corner of its board,
 * and, while it isn't yours, its price. Tapping a tile you own puts it on; tapping one you don't
 * offers to buy it.
 */
function ShopContent() {
  const { theme, setTheme } = useTheme();
  const isTablet = useIsTablet();
  const { width: screenWidth } = useWindowDimensions();

  const [shopPage, setShopPage] = useState(0);
  const [selectedThemeName, setSelectedThemeName] = useState(theme.name);
  const scrollViewRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const padding = pagePadding(isTablet);
  const gridColumns = isTablet ? 3 : 2;
  // The standard gaps (DESIGN.md → Layout): 20 on phone, 30 on tablet.
  const tileGap = isTablet ? 30 : 20;
  const tileWidth = Math.floor((screenWidth - padding.horizontal * 2 - tileGap * (gridColumns - 1)) / gridColumns);
  const previewSize = isTablet ? 96 : 72;
  const priceIcon = isTablet ? 20 : 16;

  const styles = GlobalStyle(theme, isTablet);
  const { currency, themePrices, boardStatus, loadShop, loadPrices } = useShop();

  const localStyles = StyleSheet.create({
    switcher: {
      paddingHorizontal: padding.horizontal,
      paddingBottom: tileGap,
    },
    themeGrid: {
      paddingHorizontal: padding.horizontal,
      paddingTop: 6, // room for the selection ring around the first row
      flexDirection: "row",
      flexWrap: "wrap",
      columnGap: tileGap,
      rowGap: tileGap,
    },
    tile: { width: tileWidth },
    tileContent: {
      flex: 1,
      alignItems: "center",
      gap: isTablet ? 14 : 12,
      paddingVertical: isTablet ? 8 : 6,
    },
    tileTitle: { fontWeight: "900", textAlign: "center", alignSelf: "stretch" },
    // Always there, empty on themes you own, so every tile's name and board line up across a row.
    priceRow: {
      height: isTablet ? 30 : 24,
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    priceText: { fontWeight: "900" },
    comingSoon: { color: theme.primaryText, textAlign: "center", marginTop: padding.top },
  });

  const handleShopPageChange = (page: number) => {
    setShopPage(page);
    // Reset scroll position to the top
    scrollViewRef.current?.scrollTo({ y: 0, animated: true });
  }

  useFocusEffect(
    useCallback(() => {
      loadShop();
      loadPrices();
    }, [loadShop, loadPrices])
  );

  const themeKey = (str: string) => {
    return `${str
      .replace(/([A-Z])/g, "_$1")
      .toLowerCase()
      .replace(/^_/, "")}_board`
  }

  const checkPrice = (name: string) => {
    const key = themeKey(name);
    if (!key) return { status: "coming_soon" };

    const unlocked = boardStatus?.[key];
    if (unlocked) return { status: "unlocked" };

    const price = themePrices?.[key];
    if (price !== undefined) return { status: "locked", price };

    return { status: "coming_soon" };
  }

  const purchaseTheme = async (name: string) => {
    const success = await buyItem(themeKey(name));
    if (!success) {
      return;
    }
    await loadShop();

    setTheme(name);
    setSelectedThemeName(name as any);
  }



  const handleSwitchTheme = async (name: string) => {

    const item = checkPrice(name)
    if (item.status === "locked") {
      if (currency >= (item.price ?? Infinity)) {
        
        // const success = await buyItem(key);
        // if (!success) {
        //   return;
        // }
        // loadShop();

        // NEW: ask for confirmation first, purchase happens in purchaseTheme
        Alert.alert(
          `Buy ${camelToTitle(name)}?`,
          `This will cost ${item.price}. You'll have ${currency - (item.price as number)} left.`,
          [
            { text: "Cancel", style: "cancel" },
            { text: "Buy", onPress: () => purchaseTheme(name) },
          ]
        );
        return;
      }
      else {
        Alert.alert(
          `${camelToTitle(name)} is locked`,
          `It costs ${item.price} and you have ${currency}.`,
          [{ text: "OK" }]
        );
        return;
      }
    }
    if (item.status === "coming_soon") {
      Alert.alert(
        `${camelToTitle(name)} is locked`,
        "This theme isn't in the shop yet.",
        [{ text: "OK" }]
      );
      return;
    }

    setTheme(name);
    setSelectedThemeName(name as any);
  }

  return (
    // The grid sizes its tiles from the screen width, so the page skips its standard width.
    <TabPage tab="shop" pinned={
      <View style={localStyles.switcher}>
        <SegmentedToggle options={SHOP_PAGES} value={shopPage} onChange={handleShopPageChange} color={SHOP_PURPLE} />
      </View>
    } fullBleed scrollRef={scrollViewRef}>
      {shopPage === 0 ? (
        <View style={localStyles.themeGrid}>
          {[...Object.values(Themes), ...Object.values(ArtThemes)].map((t) => {
            const isSelected = selectedThemeName === t.name;
            const isArtTheme = Object.prototype.hasOwnProperty.call(ArtThemes, t.name);
            const artThemeBackground = themeBackground(t.name);
            const val = checkPrice(t.name);
            const isLocked = val.status !== "unlocked";
            const canBuy = val.status === "locked" && currency >= (val.price ?? Infinity);
            const title = camelToTitle(t.name);

            return (
              <View key={t.name} style={localStyles.tile}>
                <ChunkyButton color={t.secondaryButton} textColor={t.secondaryText} radius={TILE_RADIUS}
                  accessibilityLabel={!isLocked ? title : val.status === "locked" ? `${title}, ${val.price} blitz` : `${title}, coming soon`}
                  accessibilityHint={!isLocked ? "Puts this theme on" : canBuy ? "Buys this theme" : undefined}
                  onPress={() => handleSwitchTheme(t.name)}>
                  {isArtTheme && artThemeBackground && (
                    <ImageBackground source={artThemeBackground} style={[StyleSheet.absoluteFill, { opacity: 0.3 }]}
                      imageStyle={{ borderRadius: TILE_RADIUS }} />
                  )}
                  <View style={localStyles.tileContent}>
                    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}
                      style={[styles.h4, localStyles.tileTitle, { color: t.secondaryText }]}>
                      {title}
                    </Text>
                    <CheckerPreview lightColor={t.player1Square} darkColor={t.player2Square} size={previewSize} />
                    <View style={localStyles.priceRow}>
                      {isLocked && (
                        <>
                          {/* The bolt when you can afford it, the lock when you can't yet. */}
                          <HomeIcon name={canBuy ? "bolt" : "lock"} size={priceIcon} color={t.secondaryText} />
                          <Text style={[styles.b, localStyles.priceText, { color: t.secondaryText }]}>
                            {val.status === "locked" ? val.price : "Soon"}
                          </Text>
                        </>
                      )}
                    </View>
                  </View>
                </ChunkyButton>
                {isSelected && <SelectionRing color={t.secondaryButton} cardRadius={TILE_RADIUS} />}
              </View>
            );
          })}
        </View>
      ) : (
        <Text style={[styles.h4, localStyles.comingSoon]}>
          Chess piece themes coming soon!
        </Text>
      )}
    </TabPage>
  );
}
