import "../../global.css";
import { AuthProvider } from "@pinpoint/core/auth";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { useColorScheme } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { resumeSharing } from "@/lib/background-sharing";

export default function RootLayout() {
  const dark = useColorScheme() === "dark";

  useEffect(() => {
    resumeSharing().catch((err) => console.warn("Couldn't resume sharing:", err));
  }, []);

  return (
    <SafeAreaProvider>
      <ThemeProvider value={dark ? DarkTheme : DefaultTheme}>
        <StatusBar style="auto" />
        <AuthProvider>
          <Stack screenOptions={{ headerShown: false }} />
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
