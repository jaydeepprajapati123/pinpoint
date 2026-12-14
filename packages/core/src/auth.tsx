"use client";

import { isAuthRetryableFetchError, type User } from "@supabase/supabase-js";
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { authRedirectUrl } from "@pinpoint/core/auth-redirect";
import { getPlatform, getSupabase } from "@pinpoint/core/platform";
import type { Profile } from "@pinpoint/core/database.types";

/** What kind of account the current user has. */
export type Account = {
  /** Guest: lives only on this device. */
  isGuest: boolean;
  /** Confirmed email of a saved account. */
  email: string | null;
  /** Email a guest asked to save the account with, waiting for the confirmation link. */
  pendingEmail: string | null;
  /** Saved accounts confirm their email first and choose a password second. */
  hasPassword: boolean;
  /** Name given at sign-up, or the one Google shares; prefills the "what should we call you" step. */
  suggestedName: string | null;
};

type AuthState =
  | { status: "unconfigured" }
  | { status: "loading" }
  | { status: "ready"; userId: string | null; profile: Profile | null; account: Account | null };

type AuthActions = {
  /** Signs in anonymously if needed, then creates or renames the profile. */
  saveProfile: (displayName: string) => Promise<Profile>;
  /** Guest → saved account, step 1: attach an email (Supabase sends a confirmation link). */
  startSaveAccount: (email: string) => Promise<void>;
  /** Step 2, and later password changes. */
  setPassword: (password: string) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  /**
   * Creates an email + password account and, when Supabase signs it in straight away (email
   * confirmation off), its profile too. Returns false when a confirmation email was sent instead.
   */
  signUp: (email: string, password: string, displayName: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  /** Re-reads the user from Supabase, e.g. after the email was confirmed in another tab. */
  refreshAccount: () => Promise<Account | null>;
};

type AuthContextValue = AuthState & AuthActions;

/** How often to try again while the server can't be reached. */
const RETRY_MS = 3_000;

const AuthContext = createContext<AuthContextValue | null>(null);

function toAccount(user: User): Account {
  return {
    isGuest: user.is_anonymous ?? false,
    email: user.is_anonymous ? null : (user.email ?? null),
    pendingEmail: user.new_email ?? null,
    hasPassword: user.user_metadata?.has_password === true,
    suggestedName: metadataName(user.user_metadata),
  };
}

function metadataName(meta: Record<string, unknown> | undefined): string | null {
  for (const key of ["display_name", "full_name", "name"]) {
    const value = meta?.[key];
    if (typeof value === "string" && value.trim()) return value.trim().slice(0, 40);
  }
  return null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  // undefined = not known yet; null = no session.
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [profileEntry, setProfileEntry] = useState<{ userId: string; profile: Profile | null }>();
  const userId = user === undefined ? undefined : (user?.id ?? null);

  useEffect(() => {
    if (!getPlatform().isSupabaseConfigured) return;
    const supabase = getSupabase();
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      const { data, error } = await supabase.auth.getSession();
      if (cancelled) return;
      // Offline with an expired token: there is a session, it just can't be renewed yet. Keep waiting,
      // because the login screen would invite guests to start over and lose their rooms.
      if (isAuthRetryableFetchError(error)) retry = setTimeout(load, RETRY_MS);
      else setUser(data.session?.user ?? null);
    };
    void load();

    // Keep this callback synchronous: awaiting Supabase calls inside it can deadlock the auth lock.
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      // load() handles the first state: this event can't tell "signed out" from "offline".
      if (event !== "INITIAL_SESSION") setUser(session?.user ?? null);
    });
    return () => {
      cancelled = true;
      clearTimeout(retry);
      data.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      const { data, status } = await getSupabase().from("profiles").select("*").eq("id", userId).maybeSingle();
      if (cancelled) return;
      // Status 0: the server wasn't reached, which doesn't mean there's no profile.
      if (status === 0) {
        retry = setTimeout(load, RETRY_MS);
        return;
      }
      // saveProfile may have already stored a fresher profile for this user; don't clobber it with null.
      setProfileEntry((prev) => ({
        userId,
        profile: data ?? (prev?.userId === userId ? prev.profile : null),
      }));
    };
    void load();

    return () => {
      cancelled = true;
      clearTimeout(retry);
    };
  }, [userId]);

  // undefined = still loading for the current user.
  const profile: Profile | null | undefined =
    userId === null ? null : profileEntry && profileEntry.userId === userId ? profileEntry.profile : undefined;

  const saveProfile = useCallback(async (displayName: string) => {
    const supabase = getSupabase();
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) {
      const { error } = await supabase.auth.signInAnonymously();
      if (error) throw error;
    }
    const { data, error } = await supabase.rpc("set_profile", { p_display_name: displayName });
    if (error) throw error;
    setProfileEntry({ userId: data.id, profile: data });
    return data;
  }, []);

  const startSaveAccount = useCallback(async (email: string) => {
    const { data, error } = await getSupabase().auth.updateUser(
      { email },
      { emailRedirectTo: authRedirectUrl("/account?confirmed=1") },
    );
    if (error) throw error;
    setUser(data.user);
  }, []);

  const setPassword = useCallback(async (password: string) => {
    const { data, error } = await getSupabase().auth.updateUser({
      password,
      data: { has_password: true },
    });
    if (error) throw error;
    setUser(data.user);
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    await getPlatform().beforeSessionEnds?.();
    const { error } = await getSupabase().auth.signInWithPassword({ email, password });
    if (error) throw error;
  }, []);

  const signUp = useCallback(async (email: string, password: string, displayName: string) => {
    await getPlatform().beforeSessionEnds?.();
    const supabase = getSupabase();
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { has_password: true, display_name: displayName },
        emailRedirectTo: authRedirectUrl("/"),
      },
    });
    if (error) throw error;
    if (!data.session) return false;
    const { data: profile, error: profileError } = await supabase.rpc("set_profile", { p_display_name: displayName });
    if (profileError) throw profileError;
    setProfileEntry({ userId: profile.id, profile });
    return true;
  }, []);

  const signOut = useCallback(async () => {
    await getPlatform().beforeSessionEnds?.();
    // "local" ends only this device's session; other devices stay signed in.
    const { error } = await getSupabase().auth.signOut({ scope: "local" });
    if (error) throw error;
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    const { error } = await getSupabase().auth.resetPasswordForEmail(email, {
      redirectTo: authRedirectUrl("/auth/reset"),
    });
    if (error) throw error;
  }, []);

  const refreshAccount = useCallback(async () => {
    const supabase = getSupabase();
    // getUser() asks the server, so it sees an email confirmed in another tab or device…
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return null;
    // …and refreshing the session puts the new is_anonymous claim into the access token RLS sees.
    if (data.user.is_anonymous !== user?.is_anonymous) await supabase.auth.refreshSession();
    setUser(data.user);
    return toAccount(data.user);
  }, [user?.is_anonymous]);

  const actions = useMemo<AuthActions>(
    () => ({ saveProfile, startSaveAccount, setPassword, signIn, signUp, signOut, requestPasswordReset, refreshAccount }),
    [saveProfile, startSaveAccount, setPassword, signIn, signUp, signOut, requestPasswordReset, refreshAccount],
  );

  const value = useMemo<AuthContextValue>(() => {
    if (!getPlatform().isSupabaseConfigured) return { status: "unconfigured", ...actions };
    if (userId === undefined || profile === undefined) return { status: "loading", ...actions };
    return { status: "ready", userId, profile, account: user ? toAccount(user) : null, ...actions };
  }, [userId, profile, user, actions]);

  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth(): AuthContextValue {
  const ctx = use(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
