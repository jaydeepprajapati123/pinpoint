import "../../global.css";
import { AuthProvider } from "@pinpoint/core/auth";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { useColorScheme } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { endExpiredSharing, resumeSharing } from "@/lib/background-sharing";
import { useAppReturn } from "@/lib/use-app-return";

const resume = () => {
  resumeSharing().catch((err) => console.warn("Couldn't resume sharing:", err));
};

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
            <Stack screenOptions={{ headerShown: false }} />
          </AuthProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
