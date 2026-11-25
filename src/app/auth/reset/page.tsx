import type { Metadata } from "next";
import { AuthShell } from "@/components/account/auth-shell";
import { ResetPasswordPanel } from "@/components/account/reset-password-panel";

export const metadata: Metadata = { title: "Choose a new password" };

export default function ResetPasswordPage() {
  return (
    <AuthShell>
      <ResetPasswordPanel />
    </AuthShell>
  );
}
