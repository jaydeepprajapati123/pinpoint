"use client";

import Link from "next/link";
import { Eye, EyeOff, UserRound } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { Notice } from "@/components/account/auth-shell";
import { GOOGLE_AUTH_ENABLED, GoogleButton } from "@/components/account/google-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { friendlyError } from "@pinpoint/core/errors";
import { displayNameSchema, emailSchema, firstError, passwordSchema } from "@pinpoint/core/schemas";
import { cn } from "@/lib/utils";
import { useAuth } from "./auth-provider";
import { NameForm } from "./name-form";

type Mode = "sign-in" | "sign-up";

/**
 * Every way in, on one card: Google, email + password (sign in or create an account), or a guest
 * account that only needs a name. `onDone` runs once the person is signed in and has a profile.
 */
export function LoginPanel({
  next,
  allowGuest = true,
  guestLabel = "Continue as guest",
  onDone,
}: {
  /** Where Google and email-confirmation links come back to. */
  next: string;
  allowGuest?: boolean;
  guestLabel?: string;
  onDone?: () => void;
}) {
  const [guestOpen, setGuestOpen] = useState(false);

  return (
    <div className="flex flex-col gap-4">
      {GOOGLE_AUTH_ENABLED && (
        <>
          <GoogleButton mode="sign-in" next={next} className="h-12 rounded-full text-[15px] font-semibold" />
          <Divider>or use email</Divider>
        </>
      )}
      <EmailAuthForm onDone={onDone} />
      {allowGuest && (
        <>
          <Divider>or</Divider>
          {guestOpen ? (
            <div className="rounded-3xl bg-muted/60 p-4">
              <NameForm submitLabel="Continue" onSaved={onDone} />
            </div>
          ) : (
            <Button
              type="button"
              variant="secondary"
              onClick={() => setGuestOpen(true)}
              className="h-12 rounded-full text-[15px] font-semibold"
            >
              <UserRound aria-hidden />
              {guestLabel}
            </Button>
          )}
          {!guestOpen && (
            <p className="-mt-1 text-center text-xs text-muted-foreground">
              No sign-up needed. You can save a guest account later to keep your rooms.
            </p>
          )}
        </>
      )}
    </div>
  );
}

function EmailAuthForm({ onDone }: { onDone?: () => void }) {
  const auth = useAuth();
  const [mode, setMode] = useState<Mode>("sign-in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const signingUp = mode === "sign-up";

  function switchMode(to: Mode) {
    setMode(to);
    setError(null);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const parsedName = signingUp ? displayNameSchema.safeParse(name) : null;
    if (parsedName && !parsedName.success) return setError(firstError(parsedName));
    const parsedEmail = emailSchema.safeParse(email);
    if (!parsedEmail.success) return setError(firstError(parsedEmail));
    if (signingUp) {
      const parsedPassword = passwordSchema.safeParse(password);
      if (!parsedPassword.success) return setError(firstError(parsedPassword));
    } else if (!password) {
      return setError("Enter your password");
    }

    setPending(true);
    setError(null);
    try {
      if (signingUp) {
        const displayName = parsedName?.success ? parsedName.data : "";
        const signedIn = await auth.signUp(parsedEmail.data, password, displayName);
        if (!signedIn) {
          setSentTo(parsedEmail.data);
          setPending(false);
          return;
        }
        toast.success("Account created");
      } else {
        await auth.signIn(parsedEmail.data, password);
        toast.success("Signed in");
      }
      onDone?.();
    } catch (err) {
      setError(friendlyError(err));
      setPending(false);
    }
  }

  if (sentTo) {
    return (
      <Notice tone="success">
        Almost done: open the link we sent to <span className="font-medium">{sentTo}</span> to confirm your
        account.
      </Notice>
    );
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3" noValidate>
      <div role="group" aria-label="Email account" className="grid grid-cols-2 gap-1 rounded-full bg-muted p-1">
        {(
          [
            ["sign-in", "Sign in"],
            ["sign-up", "Create account"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={mode === value}
            onClick={() => switchMode(value)}
            className={cn(
              "h-9 rounded-full text-sm font-semibold transition-[background-color,color,box-shadow] duration-200 ease-spring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
              mode === value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {signingUp && (
        <Field id="login-name" label="Your name">
          <Input
            id="login-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Priya"
            autoComplete="nickname"
            maxLength={40}
            className="h-12 rounded-2xl px-4 text-base"
            aria-invalid={Boolean(error)}
          />
        </Field>
      )}
      <Field id="login-email" label="Email">
        <Input
          id="login-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          autoComplete="email"
          inputMode="email"
          className="h-12 rounded-2xl px-4 text-base"
          aria-invalid={Boolean(error)}
        />
      </Field>
      <Field
        id="login-password"
        label="Password"
        aside={
          !signingUp && (
            <Link href="/forgot-password" className="text-xs text-muted-foreground hover:text-foreground">
              Forgot password?
            </Link>
          )
        }
      >
        <div className="relative">
          <Input
            id="login-password"
            type={showPassword ? "text" : "password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={signingUp ? "At least 8 characters" : undefined}
            autoComplete={signingUp ? "new-password" : "current-password"}
            className="h-12 rounded-2xl pr-12 pl-4 text-base"
            aria-invalid={Boolean(error)}
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute inset-y-0 right-1 my-auto flex size-10 items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            {showPassword ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}
          </button>
        </div>
      </Field>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={pending} className="mt-1 h-12 rounded-full text-[15px] font-semibold">
        {pending ? (signingUp ? "Creating account…" : "Signing in…") : signingUp ? "Create account" : "Sign in"}
      </Button>
    </form>
  );
}

function Field({ id, label, aside, children }: { id: string; label: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <div className="flex items-baseline justify-between px-1">
        <Label htmlFor={id}>{label}</Label>
        {aside}
      </div>
      {children}
    </div>
  );
}

function Divider({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-3 text-xs text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
      {children}
    </p>
  );
}
