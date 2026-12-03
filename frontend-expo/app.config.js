export default {
  expo: {
    name: "chessblitz-frontend",
    slug: "chessblitz-frontend",
    version: "1.0.0",
    orientation: "portrait",
    icon: "./assets/images/icon.png",
    scheme: "myapp",
    userInterfaceStyle: "automatic",
    newArchEnabled: true,
    ios: {
      supportsTablet: true,
      bundleIdentifier: "com.anonymous.chessblitz-frontend",
    },
    android: {
      adaptiveIcon: {
        foregroundImage: "./assets/images/adaptive-icon.png",
        backgroundColor: "#ffffff",
      },
    },
    web: {
      bundler: "metro",
      output: "static",
      favicon: "./assets/images/favicon.png",
    },
    plugins: [
      "expo-router",
      [
        "expo-splash-screen",
        {
          image: "./assets/images/splash-icon.png",
          imageWidth: 200,
          resizeMode: "contain",
          backgroundColor: "#ffffff",
        },
      ],
      "expo-font",
      "expo-status-bar",
      "expo-web-browser",
      ["expo-image-picker", {
        photosPermission: "Choose a profile photo for ChessBlitz.",
        cameraPermission: false,
        microphonePermission: false,
      }]
    ],
    experiments: {
      typedRoutes: true,
    },
    extra: {
      supabaseUrl: process.env.EXPO_SUPABASE_URL,
      supabaseKey: process.env.EXPO_SUPABASE_KEY,
      apiBaseUrl: process.env.EXPO_PUBLIC_API_URL || process.env.EXPO_API_BASE_URL,
    },
  },
};
