"use client";

import Link from "next/link";
import { ThemeToggle } from "@/components/theme-toggle";
import { useState } from "react";
import { GuestBadge } from "@/components/account/guest-nudges";
import { useAuth } from "@/components/auth/auth-provider";
import { NameForm } from "@/components/auth/name-form";
import { MemberAvatar } from "@/components/member-avatar";
import { SetupNotice } from "@/components/setup-notice";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CreateRoomForm } from "./create-room-form";
import { JoinRoomForm } from "./join-room-form";
import { MyRooms } from "./my-rooms";

export function HomeActions() {
  const auth = useAuth();
  const [editingName, setEditingName] = useState(false);

  if (auth.status === "unconfigured") return <SetupNotice />;
  if (auth.status === "loading") {
    return <div className="h-40 animate-pulse rounded-xl bg-muted" aria-label="Loading" />;
  }

  const { profile, userId, account } = auth;

  if (!profile || editingName) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{profile ? "Change your name" : "First, what should we call you?"}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <NameForm
            initialName={profile?.display_name ?? ""}
            submitLabel={profile ? "Save" : "Continue"}
            onSaved={() => setEditingName(false)}
          />
          {!profile && (
            <p className="text-sm text-muted-foreground">
              Already saved an account?{" "}
              <Link href="/sign-in" className="font-medium text-foreground underline underline-offset-4">
                Sign in
              </Link>
            </p>
          )}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <MemberAvatar name={profile.display_name} color={profile.avatar_color} />
        <p className="text-sm">
          You&apos;re <span className="font-medium">{profile.display_name}</span>
        </p>
        {account?.isGuest && <GuestBadge />}
        <div className="ml-auto flex items-center">
          <Button variant="link" size="sm" onClick={() => setEditingName(true)}>
            Change name
          </Button>
          <Button variant="link" size="sm" nativeButton={false} render={<Link href="/account" />}>
            Account
          </Button>
          <ThemeToggle />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Create a room</CardTitle>
            <CardDescription>You&apos;ll get a code to share.</CardDescription>
          </CardHeader>
          <CardContent>
            <CreateRoomForm />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Join a room</CardTitle>
            <CardDescription>Enter the 8-character code.</CardDescription>
          </CardHeader>
          <CardContent>
            <JoinRoomForm />
          </CardContent>
        </Card>
      </div>

      {userId && <MyRooms userId={userId} />}
    </div>
  );
}
