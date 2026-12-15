import { useAuth } from "@pinpoint/core/auth";
import { friendlyError } from "@pinpoint/core/errors";
import { displayNameSchema, emailSchema, firstError, passwordSchema } from "@pinpoint/core/schemas";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { NameForm } from "./name-form";
import { Button, EmailField, ErrorText, Field, Hint, Notice, PasswordField, TextButton } from "./ui";

type Mode = "sign-in" | "sign-up";

/** Email sign-in, a new account, or a guest account that only needs a name. */
export function LoginPanel({
  allowGuest = true,
  guestLabel = "Continue as guest",
  onDone,
}: {
  allowGuest?: boolean;
  guestLabel?: string;
  onDone?: () => void;
}) {
  const [guestOpen, setGuestOpen] = useState(false);

  return (
    <>
      <EmailAuthForm onDone={onDone} />
      {allowGuest && (
        <View className="gap-3 border-t border-border pt-4">
          {guestOpen ? (
            <NameForm onSaved={onDone} />
          ) : (
            <>
              <Button variant="secondary" onPress={() => setGuestOpen(true)}>
                {guestLabel}
              </Button>
              <Hint>No sign-up needed. You can save a guest account later to keep your rooms.</Hint>
            </>
          )}
        </View>
      )}
    </>
  );
}

function EmailAuthForm({ onDone }: { onDone?: () => void }) {
  const auth = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("sign-in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const signingUp = mode === "sign-up";
  const switchMode = (to: Mode) => {
    setMode(to);
    setError(null);
  };

  const submit = async () => {
    const parsedName = displayNameSchema.safeParse(name);
    if (signingUp && !parsedName.success) return setError(firstError(parsedName));
    const parsedEmail = emailSchema.safeParse(email);
    if (!parsedEmail.success) return setError(firstError(parsedEmail));
    const parsedPassword = passwordSchema.safeParse(password);
    if (signingUp && !parsedPassword.success) return setError(firstError(parsedPassword));
    if (!password) return setError("Enter your password");

    setPending(true);
    setError(null);
    try {
      if (signingUp) {
        const signedIn = await auth.signUp(parsedEmail.data, password, name.trim());
        if (!signedIn) return setSentTo(parsedEmail.data);
      } else {
        await auth.signIn(parsedEmail.data, password);
      }
      onDone?.();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setPending(false);
    }
  };

  if (sentTo) {
    return (
      <>
        <Notice>
          Almost done: open the link we sent to {sentTo}. It opens the Pinpoint website to confirm your email. Then
          come back here and sign in.
        </Notice>
        <Button
          onPress={() => {
            setSentTo(null);
            switchMode("sign-in");
          }}
        >
          I&apos;ve confirmed it
        </Button>
      </>
    );
  }

  return (
    <>
      <View accessibilityRole="tablist" className="flex-row gap-1 rounded-full bg-muted p-1">
        <ModeTab label="Sign in" selected={!signingUp} onPress={() => switchMode("sign-in")} />
        <ModeTab label="Create account" selected={signingUp} onPress={() => switchMode("sign-up")} />
      </View>
      {signingUp && (
        <Field
          label="Your name"
          value={name}
          onChangeText={setName}
          placeholder="e.g. Priya"
          autoComplete="nickname"
          maxLength={40}
        />
      )}
      <EmailField value={email} onChangeText={setEmail} />
      <PasswordField
        isNew={signingUp}
        value={password}
        onChangeText={setPassword}
        placeholder={signingUp ? "At least 8 characters" : undefined}
        onSubmitEditing={submit}
      />
      <ErrorText>{error}</ErrorText>
      <Button onPress={submit} pending={pending}>
        {signingUp ? "Create account" : "Sign in"}
      </Button>
      {!signingUp && <TextButton onPress={() => router.push("/forgot-password")}>Forgot password?</TextButton>}
    </>
  );
}

function ModeTab({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      onPress={onPress}
      className={`h-11 flex-1 items-center justify-center rounded-full ${selected ? "bg-card" : ""}`}
    >
      <Text className={`text-sm font-semibold ${selected ? "text-foreground" : "text-muted-foreground"}`}>
        {label}
      </Text>
    </Pressable>
  );
}
