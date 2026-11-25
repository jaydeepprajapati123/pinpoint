"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useAuth } from "@/components/auth/auth-provider";
import { SetupNotice } from "@/components/setup-notice";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PasswordForm } from "./password-form";

/** Reached from a password-reset email, after /auth/confirm has signed the user in. */
export function ResetPasswordPanel() {
  const auth = useAuth();
  const router = useRouter();

  if (auth.status === "unconfigured") return <SetupNotice />;
  if (auth.status === "loading") return <div className="h-48 animate-pulse rounded-xl bg-muted" />;

  const account = auth.account;
  if (!account || account.isGuest) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>This reset link has expired</CardTitle>
          <CardDescription>Request a new link and open it in this browser.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button nativeButton={false} render={<Link href="/forgot-password" />}>
            Request a new link
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Choose a new password</CardTitle>
        <CardDescription>
          For <span className="font-medium text-foreground">{account.email}</span>.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <PasswordForm
          email={account.email}
          submitLabel="Save new password"
          onDone={() => {
            toast.success("Password updated. You're signed in.");
            router.push("/");
          }}
        />
      </CardContent>
    </Card>
  );
}
