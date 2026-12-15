import X from "lucide-react-native/icons/x";
import { useEffect, type ReactNode } from "react";
import { BackHandler, KeyboardAvoidingView, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { IconButton } from "./icon";

/**
 * A full-screen layer over the room. Not a Modal: on Android those get no keyboard events, so the
 * keyboard would cover the text fields.
 */
export function Panel({
  title,
  onClose,
  scroll = true,
  children,
}: {
  title: string;
  onClose: () => void;
  /** False for content that scrolls by itself. */
  scroll?: boolean;
  children: ReactNode;
}) {
  useEffect(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => back.remove();
  }, [onClose]);

  return (
    // Android draws siblings by elevation, so this has to beat the header's shadow.
    <View accessibilityViewIsModal className="absolute inset-0 bg-background" style={{ zIndex: 20, elevation: 20 }}>
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView className="flex-1" behavior="padding">
          <View className="flex-row items-center justify-between border-b border-border py-1 pl-4 pr-2">
            <Text accessibilityRole="header" className="flex-1 text-lg font-bold text-foreground">
              {title}
            </Text>
            <IconButton icon={X} label={`Close ${title.toLowerCase()}`} onPress={onClose} />
          </View>
          {scroll ? (
            <ScrollView contentContainerClassName="gap-5 p-4" keyboardShouldPersistTaps="handled">
              {children}
            </ScrollView>
          ) : (
            children
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}
