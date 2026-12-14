"use client";

import Link from "next/link";
import { MapPinned, Pencil } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { GuestBadge } from "@/components/account/guest-nudges";
import { useAuth } from "@/components/auth/auth-provider";
import { LoginPanel } from "@/components/auth/login-panel";
import { NameForm } from "@/components/auth/name-form";
import { MemberAvatar } from "@/components/member-avatar";
import { SetupNotice } from "@/components/setup-notice";
import { ThemeToggle } from "@/components/theme-toggle";
import { friendlyError } from "@pinpoint/core/errors";
import { CreateRoomForm } from "./create-room-form";
import { JoinRoomForm } from "./join-room-form";
import { MyRooms } from "./my-rooms";

export function HomeActions() {
  const auth = useAuth();
  const [editingName, setEditingName] = useState(false);

  if (auth.status === "unconfigured") return <SetupNotice />;
  if (auth.status === "loading") {
    return (
      <div className="flex flex-col gap-6" aria-label="Loading">
        <Brand />
        <div className="h-28 animate-pulse rounded-3xl bg-muted" />
        <div className="h-72 animate-pulse rounded-[28px] bg-muted" />
      </div>
    );
  }

  const { profile, userId, account } = auth;

  // 1. Not signed in at all: the login screen.
  if (!userId) return <Welcome />;

  // 2. Signed in but no name yet (a new Google account, say), or renaming.
  if (!profile || editingName) {
    return (
      <div className="flex flex-col gap-6">
        <Brand />
        <section className="flex flex-col gap-4 rounded-[28px] border bg-card p-5 shadow-[0_12px_32px_-16px_rgb(15_23_42/0.25)] sm:p-6">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">
              {profile ? "Change your name" : "What should we call you?"}
            </h1>
            {account?.email && !profile && (
              <p className="text-sm text-muted-foreground">Signed in as {account.email}</p>
            )}
          </div>
          <NameForm
            initialName={profile?.display_name ?? account?.suggestedName ?? ""}
            submitLabel={profile ? "Save" : "Continue"}
            onSaved={() => setEditingName(false)}
          />
          {profile ? (
            <button
              type="button"
              onClick={() => setEditingName(false)}
              className="self-start text-sm text-muted-foreground hover:text-foreground"
            >
              Cancel
            </button>
          ) : (
            <SignOutLink />
          )}
        </section>
      </div>
    );
  }

  // 3. Home: pick a room or start one.
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-3">
        <Brand />
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <Link
            href="/account"
            aria-label="Your account"
            className="rounded-full focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <MemberAvatar
              name={profile.display_name}
              color={profile.avatar_color}
              className="size-10 text-sm ring-[2.5px] ring-live ring-offset-2 ring-offset-background"
            />
          </Link>
        </div>
      </div>

      <header className="flex flex-col gap-1.5">
        <div className="flex items-center gap-1">
          <h1 className="min-w-0 truncate text-[32px] leading-tight font-bold tracking-tight">
            Hi, {profile.display_name}
          </h1>
          <button
            type="button"
            onClick={() => setEditingName(true)}
            aria-label="Change your name"
            className="flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <Pencil className="size-4" />
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-muted-foreground">Open one of your rooms, or start a new one.</p>
          {account?.isGuest && <GuestBadge />}
        </div>
      </header>

      {userId && <MyRooms userId={userId} />}

      <section
        aria-labelledby="start-heading"
        className="flex flex-col gap-5 rounded-[28px] border bg-card p-5 shadow-[0_12px_32px_-16px_rgb(15_23_42/0.25)] sm:p-6"
      >
        <div>
          <h2 id="start-heading" className="text-xl font-semibold tracking-tight">
            Start a room
          </h2>
          <p className="text-sm text-muted-foreground">You&apos;ll get a code to share with your group.</p>
        </div>
        <CreateRoomForm />
        <div className="h-px bg-border" />
        <JoinRoomForm />
      </section>
    </div>
  );
}

function Welcome() {
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-4">
          <Brand />
          <span className="flex items-center -space-x-2.5" aria-hidden>
            {[
              ["#e0457b", "PR"],
              ["#2f7cf6", "AR"],
              ["#13a37a", "ME"],
            ].map(([color, label], i) => (
              <span
                key={label}
                className="flex size-9 animate-marker-pop items-center justify-center rounded-full border-[2.5px] border-background text-[11px] font-bold text-white"
                style={{ backgroundColor: color, animationDelay: `${i * 90}ms`, boxShadow: "0 0 0 2px var(--live)" }}
              >
                {label}
              </span>
            ))}
          </span>
        </div>
        <h1 className="text-[28px] leading-[1.1] font-bold tracking-tight text-balance sm:text-4xl">
          See where your group is, and meet up without the back-and-forth.
        </h1>
        <p className="text-[15px] text-muted-foreground">
          Share a room code and everyone in it sees each other on the map.
        </p>
      </header>

      <section
        aria-labelledby="login-heading"
        className="flex flex-col gap-5 rounded-[28px] border bg-card p-5 shadow-[0_12px_32px_-16px_rgb(15_23_42/0.25)] sm:p-6"
      >
        <div>
          <h2 id="login-heading" className="text-xl font-semibold tracking-tight">
            Get started
          </h2>
          <p className="text-sm text-muted-foreground">Sign in to keep your rooms on every device, or try it as a guest.</p>
        </div>
        <LoginPanel next="/" />
      </section>
    </div>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-2">
      <span className="flex size-9 items-center justify-center rounded-full bg-primary text-primary-foreground">
        <MapPinned className="size-5" aria-hidden />
      </span>
      <span className="text-lg font-bold tracking-tight">Pinpoint</span>
    </div>
  );
}

function SignOutLink() {
  const { signOut } = useAuth();
  return (
    <button
      type="button"
      onClick={() => signOut().catch((err) => toast.error(friendlyError(err)))}
      className="self-start text-sm text-muted-foreground hover:text-foreground"
    >
      Not you? Sign out
    </button>
  );
}
