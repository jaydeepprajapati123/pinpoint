import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/account/auth-shell";
import { ForgotPasswordPanel } from "@/components/account/forgot-password-panel";

export const metadata: Metadata = { title: "Reset your password" };

export default function ForgotPasswordPage() {
  return (
    <AuthShell backHref="/sign-in">
      <Suspense fallback={<div className="h-48 animate-pulse rounded-xl bg-muted" />}>
        <ForgotPasswordPanel />
      </Suspense>
    </AuthShell>
  );
}
