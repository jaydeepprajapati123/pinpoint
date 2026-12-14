import "./global.css";
import type { Session } from "@supabase/supabase-js";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { JoinScreen, type OpenRoom } from "./src/components/join-screen";
import { RoomScreen } from "./src/components/room-screen";
import { resumeSharing } from "./src/lib/background-sharing";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "./src/lib/supabase";

/** Phase 0 test app: guest sign-in, one room, map and background sharing. See PHASE0.md. */
export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="auto" />
      <SafeAreaView className="flex-1 bg-background">
        {isSupabaseConfigured ? (
          <Main />
        ) : (
          <View className="flex-1 justify-center p-6">
            <Text className="text-base text-foreground">
              Supabase isn&apos;t configured. Copy .env.example to .env.local, fill it in and restart Expo.
            </Text>
          </View>
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function Main() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [room, setRoom] = useState<OpenRoom | null>(null);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    // Keep this callback synchronous: awaiting Supabase calls inside it can deadlock the auth lock.
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    resumeSharing().catch((err) => console.warn("Couldn't resume sharing:", err));
    return () => data.subscription.unsubscribe();
  }, []);

  if (session === undefined) {
    return (
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator accessibilityLabel="Loading" />
      </View>
    );
  }
  if (session && room) {
    return <RoomScreen key={room.id} room={room} userId={session.user.id} onBack={() => setRoom(null)} />;
  }
  return <JoinScreen userId={session?.user.id ?? null} onOpen={setRoom} />;
}
