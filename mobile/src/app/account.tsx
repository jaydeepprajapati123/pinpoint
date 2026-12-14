import { useAuth, type Account } from "@pinpoint/core/auth";
import { friendlyError } from "@pinpoint/core/errors";
import { firstError, passwordSchema } from "@pinpoint/core/schemas";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Alert } from "react-native";
import { EmailForm } from "@/components/email-form";
import { LoginPanel } from "@/components/login-panel";
import { Button, Card, ErrorText, Hint, Loading, Notice, Page, PasswordField, TextButton } from "@/components/ui";
import { useAppReturn } from "@/lib/use-app-return";

export default function AccountScreen() {
  const auth = useAuth();
  const { refreshAccount } = auth;
  const account = auth.status === "ready" ? auth.account : null;
  const signedIn = account !== null;

  // The saved session can hold a stale copy of the account. Ask the server on arrival, and again when
  // the person comes back from confirming their email on the website.
  useEffect(() => {
    if (signedIn) void refreshAccount();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refreshAccount changes when the answer does
  }, [signedIn]);
  useAppReturn(() => {
    if (signedIn) void refreshAccount();
  });

  if (auth.status === "loading") return <Loading />;

  return (
    <Page back>
      {!account ? (
        <Card title="Sign in">
          <LoginPanel />
        </Card>
      ) : account.isGuest ? (
        <GuestAccount account={account} />
      ) : !account.hasPassword ? (
        <Card title="One last step: choose a password">
          <Hint>
            {account.email} is confirmed and your rooms are safe. Add a password so you can sign in on other devices.
          </Hint>
          <PasswordForm submitLabel="Save password" />
        </Card>
      ) : (
        <SavedAccount account={account} />
      )}
    </Page>
  );
}

function GuestAccount({ account }: { account: Account }) {
  const { startSaveAccount, refreshAccount } = useAuth();
  const router = useRouter();
  const signOut = useSignOut();
  const [changingEmail, setChangingEmail] = useState(false);
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const pending = account.pendingEmail;

  const check = async () => {
    setChecking(true);
    const latest = await refreshAccount();
    setChecking(false);
    if (!latest) setMessage("Can't reach the server. Check your connection.");
    else if (latest.isGuest) setMessage("Not confirmed yet. Open the link in the email, then try again.");
  };

  const resend = async (email: string) => {
    try {
      await startSaveAccount(email);
      setMessage(`Sent again to ${email}.`);
    } catch (err) {
      setMessage(friendlyError(err));
    }
  };

  return (
    <>
      {pending && !changingEmail ? (
        <Card title="Check your inbox">
          <Hint>
            We sent a link to {pending}. It opens the Pinpoint website to confirm your email. Then come back here:
            nothing changes until you do.
          </Hint>
          {message && <Notice>{message}</Notice>}
          <Button onPress={check} pending={checking}>
            I&apos;ve confirmed it
          </Button>
          <TextButton onPress={() => void resend(pending)}>Resend email</TextButton>
          <TextButton onPress={() => setChangingEmail(true)}>Use a different email</TextButton>
        </Card>
      ) : (
        <Card title="Save your account">
          <Hint>
            Guest accounts only live on this phone: removing the app or switching phones loses your rooms and pins. Add
            an email and password to keep everything and sign in anywhere.
          </Hint>
          <EmailForm
            submitLabel="Send confirmation link"
            onSubmit={async (email) => {
              await startSaveAccount(email);
              setMessage(null);
              setChangingEmail(false);
            }}
          />
        </Card>
      )}
      <TextButton onPress={() => router.push("/sign-in")}>Sign in to a saved account</TextButton>
      <ErrorText>{signOut.error}</ErrorText>
      <TextButton
        danger
        onPress={() =>
          Alert.alert(
            "Forget this guest account?",
            "Guest accounts can't be recovered. You'll lose access to your rooms and private pins for good.",
            [
              { text: "Cancel", style: "cancel" },
              { text: "Forget it", style: "destructive", onPress: () => void signOut.run() },
            ],
          )
        }
      >
        Forget this account
      </TextButton>
    </>
  );
}

function SavedAccount({ account }: { account: Account }) {
  const signOut = useSignOut();
  const [changingPassword, setChangingPassword] = useState(false);
  const [updated, setUpdated] = useState(false);

  return (
    <>
      <Card title="Your account">
        <Hint>
          Signed in as {account.email}. Your rooms and pins follow you to any device you sign in on.
        </Hint>
        {updated && <Notice>Password updated.</Notice>}
        <Button
          variant="secondary"
          onPress={() => {
            setUpdated(false);
            setChangingPassword((v) => !v);
          }}
        >
          {changingPassword ? "Cancel" : "Change password"}
        </Button>
        <ErrorText>{signOut.error}</ErrorText>
        <TextButton danger onPress={() => void signOut.run()}>
          Sign out
        </TextButton>
      </Card>
      {changingPassword && (
        <Card title="Change password">
          <PasswordForm
            submitLabel="Update password"
            onDone={() => {
              setChangingPassword(false);
              setUpdated(true);
            }}
          />
        </Card>
      )}
    </>
  );
}

function PasswordForm({ submitLabel, onDone }: { submitLabel: string; onDone?: () => void }) {
  const { setPassword } = useAuth();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const submit = async () => {
    const parsed = passwordSchema.safeParse(value);
    if (!parsed.success) return setError(firstError(parsed));
    setPending(true);
    setError(null);
    try {
      await setPassword(parsed.data);
      onDone?.();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setPending(false);
    }
  };

  return (
    <>
      <PasswordField
        isNew
        label="New password"
        placeholder="At least 8 characters"
        value={value}
        onChangeText={setValue}
        onSubmitEditing={submit}
      />
      <ErrorText>{error}</ErrorText>
      <Button onPress={submit} pending={pending}>
        {submitLabel}
      </Button>
    </>
  );
}

function useSignOut() {
  const auth = useAuth();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    try {
      await auth.signOut();
      router.dismissTo("/");
    } catch (err) {
      setError(friendlyError(err));
    }
  };
  return { error, run };
}
