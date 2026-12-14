import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, type TextInputProps, View } from "react-native";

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

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View className="gap-1.5">
      <Text className="text-sm font-medium text-foreground">{label}</Text>
      <TextInput
        accessibilityLabel={label}
        className="h-12 rounded-2xl border border-input bg-card px-4 text-base text-foreground"
        {...props}
      />
    </View>
  );
}

export function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="gap-3 rounded-3xl border border-border bg-card p-4">
      <Text className="text-lg font-bold text-card-foreground">{title}</Text>
      {children}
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
