"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth/auth-provider";
import { SetupNotice } from "@/components/setup-notice";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { safeNextPath } from "@/lib/auth-redirect";
import { friendlyError } from "@/lib/errors";
import { fetchMyRooms } from "@/lib/rooms";
import { emailSchema, firstError } from "@/lib/schemas";
import { Notice } from "./auth-shell";
import { GOOGLE_AUTH_ENABLED, GoogleButton } from "./google-button";

export function SignInPanel() {
  const auth = useAuth();
  const router = useRouter();
  const next = safeNextPath(useSearchParams().get("next"), "/");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [guestRooms, setGuestRooms] = useState(0);

  const guestId = auth.status === "ready" && auth.account?.isGuest ? auth.userId : null;
  const savedEmail = auth.status === "ready" && auth.account && !auth.account.isGuest ? auth.account.email : null;

  // Signing in replaces the guest session, so tell guests what they'd leave behind.
  useEffect(() => {
    if (!guestId) return;
    let cancelled = false;
    fetchMyRooms(guestId)
      .then((rooms) => !cancelled && setGuestRooms(rooms.length))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [guestId]);

  if (auth.status === "unconfigured") return <SetupNotice />;
  if (auth.status === "loading") return <div className="h-64 animate-pulse rounded-xl bg-muted" />;

  if (savedEmail) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>You&apos;re already signed in</CardTitle>
          <CardDescription>
            This browser is signed in as <span className="font-medium text-foreground">{savedEmail}</span>.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex gap-2">
          <Button nativeButton={false} render={<Link href={next} />}>
            Continue
          </Button>
          <Button variant="outline" nativeButton={false} render={<Link href="/account" />}>
            Manage account
          </Button>
        </CardContent>
      </Card>
    );
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) return setError(firstError(parsed));
    if (!password) return setError("Enter your password");

    setPending(true);
    setError(null);
    try {
      await auth.signIn(parsed.data, password);
      toast.success("Signed in");
      router.push(next);
    } catch (err) {
      setError(friendlyError(err));
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Sign in</CardTitle>
        <CardDescription>Use the email and password you saved your account with.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {guestId && (
          <Notice tone="warning">
            You&apos;re using a guest account here
            {guestRooms > 0 ? ` with ${guestRooms} room${guestRooms === 1 ? "" : "s"}` : ""}. Signing in switches
            to your saved account, and the guest account
            {guestRooms > 0 ? "'s rooms won't move over" : " will be left behind"}.{" "}
            <Link href="/account" className="font-medium underline underline-offset-4">
              Save this guest account instead
            </Link>
          </Notice>
        )}
        {GOOGLE_AUTH_ENABLED && (
          <>
            <GoogleButton mode="sign-in" next={next} />
            <p className="flex items-center gap-3 text-xs text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
              or with email
            </p>
          </>
        )}
        <form onSubmit={onSubmit} className="grid gap-3" noValidate>
          <div className="grid gap-1.5">
            <Label htmlFor="signin-email">Email</Label>
            <Input
              id="signin-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              inputMode="email"
              aria-invalid={Boolean(error)}
            />
          </div>
          <div className="grid gap-1.5">
            <div className="flex items-baseline justify-between">
              <Label htmlFor="signin-password">Password</Label>
              <Link href="/forgot-password" className="text-xs text-muted-foreground hover:text-foreground">
                Forgot password?
              </Link>
            </div>
            <Input
              id="signin-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              aria-invalid={Boolean(error)}
            />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button type="submit" disabled={pending}>
            {pending ? "Signing in…" : "Sign in"}
          </Button>
        </form>
        <p className="text-sm text-muted-foreground">
          No account yet?{" "}
          <Link href="/" className="font-medium text-foreground underline underline-offset-4">
            Join as a guest
          </Link>
          , then save it from your account page.
        </p>
      </CardContent>
    </Card>
  );
}
