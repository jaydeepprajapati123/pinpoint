"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, Mail } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useAuth, type Account } from "@/components/auth/auth-provider";
import { ConfirmDialog } from "@/components/room/confirm-dialog";
import { SetupNotice } from "@/components/setup-notice";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { safeNextPath } from "@pinpoint/core/auth-redirect";
import { friendlyError } from "@pinpoint/core/errors";
import { EmailForm } from "./email-form";
import { GOOGLE_AUTH_ENABLED, GoogleButton } from "./google-button";
import { Notice } from "./auth-shell";
import { PasswordForm } from "./password-form";

export function AccountPanel() {
  const auth = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNextPath(params.get("next"), "/");
  const linkError = params.get("link_error") === "1";
  const justConfirmed = params.get("confirmed") === "1";

  const refreshAccount = auth.refreshAccount;
  const ready = auth.status === "ready";
  const waitingForEmail = ready && Boolean(auth.account?.pendingEmail);

  // The session cookie can hold a stale copy of the user; ask the server once on arrival,
  // and again whenever the tab regains focus while a confirmation is outstanding.
  const refreshedOnce = useRef(false);
  useEffect(() => {
    if (!ready || refreshedOnce.current) return;
    refreshedOnce.current = true;
    void refreshAccount();
  }, [ready, refreshAccount]);

  useEffect(() => {
    if (!waitingForEmail) return;
    const onFocus = () => void refreshAccount();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [waitingForEmail, refreshAccount]);

  if (auth.status === "unconfigured") return <SetupNotice />;
  if (auth.status === "loading") return <div className="h-48 animate-pulse rounded-xl bg-muted" />;

  const { account, profile } = auth;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">Your account</h1>

      {linkError && (
        <Notice tone="warning">
          That link didn&apos;t work. It may have expired, or been opened in a different browser from the one
          you started in. If you opened it on another device, your email may already be confirmed: come back
          to this page in your original browser.
        </Notice>
      )}
      {justConfirmed && account && !account.isGuest && (
        <Notice tone="success">Email confirmed.</Notice>
      )}

      {!account ? (
        <SignedOut />
      ) : account.isGuest ? (
        <GuestAccount account={account} name={profile?.display_name ?? null} />
      ) : !account.hasPassword ? (
        <FinishSetup email={account.email} onDone={() => router.push(next)} />
      ) : (
        <SavedAccount account={account} next={next} />
      )}
    </div>
  );
}

function SignedOut() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>You&apos;re not signed in on this device</CardTitle>
        <CardDescription>Sign in to a saved account, or join a room as a guest from the home page.</CardDescription>
      </CardHeader>
      <CardFooter className="gap-2">
        <Button nativeButton={false} render={<Link href="/sign-in" />}>
          Sign in
        </Button>
        <Button variant="outline" nativeButton={false} render={<Link href="/" />}>
          Continue as guest
        </Button>
      </CardFooter>
    </Card>
  );
}

function GuestAccount({ account, name }: { account: Account; name: string | null }) {
  const { startSaveAccount, refreshAccount, signOut } = useAuth();
  const router = useRouter();
  const [changingEmail, setChangingEmail] = useState(false);
  const [checking, setChecking] = useState(false);
  const [forgetOpen, setForgetOpen] = useState(false);
  const pending = account.pendingEmail;

  async function save(email: string) {
    await startSaveAccount(email);
    setChangingEmail(false);
    toast.success(`Confirmation email sent to ${email}`);
  }

  async function checkConfirmed() {
    setChecking(true);
    try {
      const latest = await refreshAccount();
      if (latest?.isGuest) toast.info("Not confirmed yet. Open the link in the email, then try again.");
    } finally {
      setChecking(false);
    }
  }

  return (
    <>
      {pending && !changingEmail ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Mail className="size-4" aria-hidden /> Check your inbox
            </CardTitle>
            <CardDescription>
              We sent a confirmation link to <span className="font-medium text-foreground">{pending}</span>. Open
              it in this browser to finish saving your account. Nothing changes until you do.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button onClick={checkConfirmed} disabled={checking}>
              {checking ? "Checking…" : "I've confirmed it"}
            </Button>
            <Button
              variant="outline"
              onClick={() => save(pending).catch((err) => toast.error(friendlyError(err)))}
            >
              Resend email
            </Button>
            <Button variant="ghost" onClick={() => setChangingEmail(true)}>
              Use a different email
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Save your account</CardTitle>
            <CardDescription>
              {name ? <>You&apos;re using Pinpoint as a guest ({name}). </> : null}
              Guest accounts only live in this browser: clearing site data, a private window, or switching
              devices loses your rooms and pins. Add an email and password to keep everything and sign in
              anywhere.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {GOOGLE_AUTH_ENABLED && (
              <>
                <GoogleButton mode="link" next="/account" />
                <p className="flex items-center gap-3 text-xs text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
                  or with email
                </p>
              </>
            )}
            <EmailForm
              submitLabel="Send confirmation link"
              pendingLabel="Sending…"
              initialEmail={changingEmail ? "" : (pending ?? "")}
              onSubmit={save}
            />
          </CardContent>
        </Card>
      )}

      <p className="text-sm text-muted-foreground">
        Already have a saved account?{" "}
        <Link href="/sign-in" className="font-medium text-foreground underline underline-offset-4">
          Sign in
        </Link>
      </p>

      <div className="mt-4 border-t pt-4">
        <Button variant="ghost" className="text-destructive" onClick={() => setForgetOpen(true)}>
          Forget this device
        </Button>
      </div>

      <ConfirmDialog
        open={forgetOpen}
        onOpenChange={setForgetOpen}
        title="Forget this guest account?"
        description="Guest accounts can't be recovered. You'll lose access to your rooms and private pins for good. Save your account first if you might want them back."
        confirmLabel="Forget it"
        destructive
        onConfirm={async () => {
          await signOut();
          router.push("/");
        }}
      />
    </>
  );
}

function FinishSetup({ email, onDone }: { email: string | null; onDone: () => void }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CheckCircle2 className="size-4 text-emerald-600" aria-hidden /> One last step: choose a password
        </CardTitle>
        <CardDescription>
          {email ? <>Your email {email} is confirmed and your rooms are safe. </> : null}
          Add a password so you can sign in on other devices.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <PasswordForm
          email={email}
          submitLabel="Save password"
          onDone={() => {
            toast.success("Account saved");
            onDone();
          }}
        />
      </CardContent>
    </Card>
  );
}

function SavedAccount({ account, next }: { account: Account; next: string }) {
  const { signOut } = useAuth();
  const router = useRouter();
  const [changingPassword, setChangingPassword] = useState(false);

  async function handleSignOut() {
    try {
      await signOut();
      router.push("/");
    } catch (err) {
      toast.error(friendlyError(err));
    }
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Saved account</CardTitle>
          <CardDescription>
            Signed in as <span className="font-medium text-foreground">{account.email}</span>. Your rooms and
            pins follow you to any device you sign in on.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {next !== "/" && (
            <Button nativeButton={false} render={<Link href={next} />}>
              Back to where you were
            </Button>
          )}
          <Button variant="outline" onClick={() => setChangingPassword((v) => !v)}>
            {changingPassword ? "Cancel" : "Change password"}
          </Button>
          <Button variant="ghost" onClick={handleSignOut}>
            Sign out
          </Button>
        </CardContent>
      </Card>

      {changingPassword && (
        <Card>
          <CardHeader>
            <CardTitle>Change password</CardTitle>
          </CardHeader>
          <CardContent>
            <PasswordForm
              email={account.email}
              submitLabel="Update password"
              onDone={() => {
                setChangingPassword(false);
                toast.success("Password updated");
              }}
            />
          </CardContent>
        </Card>
      )}
    </>
  );
}
