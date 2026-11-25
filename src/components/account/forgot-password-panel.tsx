"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { SetupNotice } from "@/components/setup-notice";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Notice } from "./auth-shell";
import { EmailForm } from "./email-form";

export function ForgotPasswordPanel() {
  const auth = useAuth();
  const linkError = useSearchParams().get("link_error") === "1";
  const [sentTo, setSentTo] = useState<string | null>(null);

  if (auth.status === "unconfigured") return <SetupNotice />;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Reset your password</CardTitle>
        <CardDescription>We&apos;ll email you a link to choose a new one.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {linkError && !sentTo && (
          <Notice tone="warning">
            That reset link didn&apos;t work. It may have expired or been opened in a different browser. Request a
            new one below and open it in this browser.
          </Notice>
        )}
        {sentTo ? (
          <Notice tone="success">
            If an account exists for <span className="font-medium">{sentTo}</span>, a reset link is on its way.
            Open it in this browser. Didn&apos;t get it? Check spam, or wait a minute and try again.
          </Notice>
        ) : (
          <EmailForm
            submitLabel="Send reset link"
            pendingLabel="Sending…"
            onSubmit={async (email) => {
              await auth.requestPasswordReset(email);
              setSentTo(email);
            }}
          />
        )}
      </CardContent>
    </Card>
  );
}
