"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { LoginPanel } from "@/components/auth/login-panel";
import { SetupNotice } from "@/components/setup-notice";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { safeNextPath } from "@pinpoint/core/auth-redirect";
import { fetchMyRooms } from "@pinpoint/core/rooms";
import { Notice } from "./auth-shell";
import { GOOGLE_AUTH_ENABLED } from "./google-button";

export function SignInPanel() {
  const auth = useAuth();
  const router = useRouter();
  const next = safeNextPath(useSearchParams().get("next"), "/");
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

  return (
    <Card>
      <CardHeader>
        <CardTitle>Sign in to Pinpoint</CardTitle>
        <CardDescription>
          {GOOGLE_AUTH_ENABLED ? "Use Google or your email" : "Use your email and password"}
          {guestId ? "." : ", or carry on as a guest."}
        </CardDescription>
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
        <LoginPanel next={next} allowGuest={!guestId} onDone={() => router.push(next)} />
      </CardContent>
    </Card>
  );
}
