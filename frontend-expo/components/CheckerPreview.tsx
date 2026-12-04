import { View, StyleSheet } from "react-native";

/**
 * A 2×2 corner of a chessboard in a theme's two square colours, as the Shop's tiles show it.
 * Its corners are rounded in proportion to its size, so it reads round like every other box.
 */
export function CheckerPreview({ lightColor, darkColor, size = 75 }: { lightColor: string; darkColor: string; size?: number }) {
  return (
    <View style={[styles.container, { width: size, height: size, borderRadius: Math.round(size * 0.18) }]}>
      <View style={[styles.square, { backgroundColor: lightColor }]} />
      <View style={[styles.square, { backgroundColor: darkColor }]} />
      <View style={[styles.square, { backgroundColor: darkColor }]} />
      <View style={[styles.square, { backgroundColor: lightColor }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    flexWrap: "wrap",
    overflow: "hidden",
  },
  square: {
    width: "50%",
    height: "50%",
  },
});
