import type { ComponentRef, ReactElement, ReactNode, Ref } from 'react';
import { ActivityIndicator, RefreshControlProps, ScrollView, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ThemeBackground from '@/components/ThemeBackground';
import type { TabName } from '@/constants/tabs';
import { useTheme } from '@/context/ThemeContext';
import { useIsTablet } from '@/hooks/useIsTablet';

/** The widest a tab page's content gets; wider screens centre it. */
export const PAGE_MAX_WIDTH = 760;

/** The space around a tab page's content, for pages that lay out their own content (`fullBleed`). */
export function pagePadding(isTablet: boolean) {
  return {
    top: isTablet ? 40 : 24,
    horizontal: isTablet ? 36 : 20,
    bottom: 40,
    /** Between the page's intro line and the content under it. */
    belowHeading: isTablet ? 32 : 24,
  };
}

type TabPageProps = {
  tab: TabName;
  /** A short intro line at the top of the content. The page's title is in the header (TopBar). */
  subtitle?: string;
  /** Kept above the scrolling content, under the intro line, which then stays put too. */
  pinned?: ReactNode;
  /** Skip the padding and max width, for pages that size their own content. */
  fullBleed?: boolean;
  /** Show a spinner in place of the content. */
  loading?: boolean;
  scrollRef?: Ref<ComponentRef<typeof ScrollView>>;
  refreshControl?: ReactElement<RefreshControlProps>;
  /** Added to the box the content sits in, such as a `gap` between its rows. */
  contentStyle?: StyleProp<ViewStyle>;
  children?: ReactNode;
};

/**
 * The frame every main tab page sits in: the theme's background (picture or colour), an optional
 * intro line, a scroll view, and the standard padding and width for the content. The page's title
 * is shown by the header, not here (DESIGN.md → Layout → Header and footer).
 */
export default function TabPage({
  tab: _tab, subtitle, pinned, fullBleed = false, loading = false,
  scrollRef, refreshControl, contentStyle, children,
}: TabPageProps) {
  const { theme } = useTheme();
  const isTablet = useIsTablet();
  const { left, right } = useSafeAreaInsets();
  const padding = pagePadding(isTablet);
  const pageHeading = subtitle ? (
    <Text style={[styles.subtitle, {
      color: theme.primaryText, fontSize: isTablet ? 22 : 17, lineHeight: isTablet ? 30 : 24,
    }]}>
      {subtitle}
    </Text>
  ) : null;
  const headingBox = { paddingHorizontal: padding.horizontal, marginBottom: padding.belowHeading };

  return (
    <GestureHandlerRootView style={styles.fill}>
      <ThemeBackground style={{ paddingLeft: left, paddingRight: right }}>
        {pinned != null && (
          <View style={{ paddingTop: padding.top }}>
            {pageHeading && <View style={headingBox}>{pageHeading}</View>}
            {pinned}
          </View>
        )}
        <ScrollView ref={scrollRef} refreshControl={refreshControl} style={styles.fill}
          contentContainerStyle={{ flexGrow: 1, paddingTop: pinned != null ? 0 : padding.top, paddingBottom: padding.bottom }}>
          {pinned == null && pageHeading && <View style={headingBox}>{pageHeading}</View>}
          {loading ? (
            <View style={styles.loading}>
              <ActivityIndicator size="large" color={theme.primaryText} />
            </View>
          ) : (
            fullBleed ? <View style={contentStyle}>{children}</View> : (
              <View style={{ paddingHorizontal: padding.horizontal }}>
                <View style={[styles.content, contentStyle]}>{children}</View>
              </View>
            )
          )}
        </ScrollView>
      </ThemeBackground>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { width: '100%', maxWidth: PAGE_MAX_WIDTH, alignSelf: 'center' },
  loading: { flex: 1, minHeight: 200, justifyContent: 'center', alignItems: 'center' },
  subtitle: { fontFamily: 'Nunito', fontWeight: '700', textAlign: 'center', opacity: 0.85,
    width: '100%', maxWidth: PAGE_MAX_WIDTH, alignSelf: 'center' },
});
