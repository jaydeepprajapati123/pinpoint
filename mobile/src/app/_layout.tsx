import "../../global.css";
import { AuthProvider, useAuth } from "@pinpoint/core/auth";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { useColorScheme } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { endExpiredSharing, resumeSharing } from "@/lib/background-sharing";
import { syncPush, usePushTaps } from "@/lib/push";
import { useAppReturn } from "@/lib/use-app-return";

const resume = () => {
  resumeSharing().catch((err) => console.warn("Couldn't resume sharing:", err));
};

/** Keeps this phone registered for whoever is signed in, and opens tapped notifications. */
function PushNotifications() {
  const auth = useAuth();
  const userId = auth.status === "ready" ? auth.userId : null;
  useEffect(() => {
    if (userId) void syncPush();
  }, [userId]);
  // Notifications may have been allowed in the phone's settings.
  useAppReturn(() => {
    if (userId) void syncPush();
  });
  usePushTaps();
  return null;
}

export default function RootLayout() {
  const dark = useColorScheme() === "dark";

  useEffect(() => {
    resume();
    const id = setInterval(() => void endExpiredSharing().catch(() => {}), 30_000);
    return () => clearInterval(id);
  }, []);
  useAppReturn(resume);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider value={dark ? DarkTheme : DefaultTheme}>
          <StatusBar style="auto" />
          <AuthProvider>
            <PushNotifications />
            <Stack screenOptions={{ headerShown: false }} />
          </AuthProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
