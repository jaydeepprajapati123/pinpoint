import { useRouter } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const VARIANTS = {
  primary: { box: "bg-primary", text: "text-primary-foreground" },
  secondary: { box: "bg-secondary", text: "text-secondary-foreground" },
  danger: { box: "bg-sos", text: "text-white" },
} as const;

export function Button({
  children,
  onPress,
  variant = "primary",
  pending = false,
  disabled = false,
  className = "",
}: {
  children: string;
  onPress: () => void;
  variant?: keyof typeof VARIANTS;
  pending?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  const style = VARIANTS[variant];
  const off = disabled || pending;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy: pending }}
      disabled={off}
      onPress={onPress}
      className={`h-12 flex-row items-center justify-center gap-2 rounded-2xl px-4 active:opacity-80 ${style.box} ${off ? "opacity-50" : ""} ${className}`}
    >
      {pending && <ActivityIndicator />}
      <Text className={`text-base font-semibold ${style.text}`}>{children}</Text>
    </Pressable>
  );
}

/** A tappable piece of text, for secondary actions. */
export function TextButton({
  children,
  onPress,
  danger = false,
}: {
  children: string;
  onPress: () => void;
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      hitSlop={8}
      className="min-h-11 justify-center self-start active:opacity-60"
    >
      <Text className={`text-base font-semibold ${danger ? "text-destructive" : "text-primary"}`}>{children}</Text>
    </Pressable>
  );
}

export function Field({ label, multiline = false, ...props }: TextInputProps & { label: string }) {
  return (
    <View className="gap-1.5">
      <Text className="text-sm font-medium text-foreground">{label}</Text>
      <TextInput
        accessibilityLabel={label}
        multiline={multiline}
        textAlignVertical={multiline ? "top" : "center"}
        className={`rounded-2xl border border-input bg-card px-4 text-base text-foreground ${multiline ? "max-h-36 min-h-24 py-3" : "h-12"}`}
        {...props}
      />
    </View>
  );
}

export function EmailField(props: TextInputProps) {
  return (
    <Field
      label="Email"
      placeholder="you@example.com"
      keyboardType="email-address"
      autoComplete="email"
      autoCapitalize="none"
      autoCorrect={false}
      {...props}
    />
  );
}

export function PasswordField({
  label = "Password",
  isNew = false,
  ...props
}: TextInputProps & { label?: string; isNew?: boolean }) {
  const [visible, setVisible] = useState(false);
  return (
    <View>
      <Field
        label={label}
        secureTextEntry={!visible}
        autoComplete={isNew ? "new-password" : "current-password"}
        autoCapitalize="none"
        autoCorrect={false}
        {...props}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={visible ? "Hide password" : "Show password"}
        onPress={() => setVisible((v) => !v)}
        className="absolute bottom-0 right-0 h-12 justify-center px-4 active:opacity-60"
      >
        <Text className="text-sm font-semibold text-primary">{visible ? "Hide" : "Show"}</Text>
      </Pressable>
    </View>
  );
}

export function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="gap-3 rounded-3xl border border-border bg-card p-4">
      <Text accessibilityRole="header" className="text-lg font-bold text-card-foreground">
        {title}
      </Text>
      {children}
    </View>
  );
}

export function Hint({ children }: { children: ReactNode }) {
  return <Text className="text-sm text-muted-foreground">{children}</Text>;
}

export function Notice({ children }: { children: ReactNode }) {
  return (
    <View accessibilityLiveRegion="polite" className="rounded-2xl bg-accent p-3">
      <Text className="text-sm text-accent-foreground">{children}</Text>
    </View>
  );
}

export function ErrorText({ children }: { children: string | null }) {
  if (!children) return null;
  return (
    <Text accessibilityRole="alert" className="text-sm text-destructive">
      {children}
    </Text>
  );
}

/** Goes back, or home when the app was opened straight onto this screen by a link. */
export function BackButton() {
  const router = useRouter();
  return (
    <TextButton onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}>Back</TextButton>
  );
}

/** A scrolling page that keeps its fields above the keyboard. */
export function Page({ children, back = false }: { children: ReactNode; back?: boolean }) {
  return (
    <SafeAreaView className="flex-1 bg-background">
      {/* "padding" on Android too: its window no longer shrinks for the keyboard. */}
      <KeyboardAvoidingView className="flex-1" behavior="padding">
        <ScrollView contentContainerClassName="gap-4 p-4" keyboardShouldPersistTaps="handled">
          {back && <BackButton />}
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function Loading() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setSlow(true), 5_000);
    return () => clearTimeout(id);
  }, []);

  return (
    <SafeAreaView className="flex-1 items-center justify-center gap-4 bg-background p-6">
      <ActivityIndicator accessibilityLabel="Loading" />
      {slow && <Hint>Still trying to connect. Check your internet connection.</Hint>}
    </SafeAreaView>
  );
}
