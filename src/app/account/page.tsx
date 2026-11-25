import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountPanel } from "@/components/account/account-panel";
import { AuthShell } from "@/components/account/auth-shell";

export const metadata: Metadata = { title: "Your account" };

export default function AccountPage() {
  return (
    <AuthShell>
      {/* Reads search params, so it renders per request behind a boundary. */}
      <Suspense fallback={<div className="h-48 animate-pulse rounded-xl bg-muted" />}>
        <AccountPanel />
      </Suspense>
    </AuthShell>
  );
}
