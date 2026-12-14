import { useAuth } from "@pinpoint/core/auth";
import { useState } from "react";
import { EmailForm } from "@/components/email-form";
import { Card, Hint, Notice, Page } from "@/components/ui";

export default function ForgotPasswordScreen() {
  const { requestPasswordReset } = useAuth();
  const [sentTo, setSentTo] = useState<string | null>(null);

  return (
    <Page back>
      <Card title="Reset your password">
        {sentTo ? (
          <Notice>
            If an account exists for {sentTo}, a reset link is on its way. It opens the Pinpoint website, where you
            choose a new password. Then come back here and sign in with it.
          </Notice>
        ) : (
          <>
            <Hint>We&apos;ll email you a link to choose a new one.</Hint>
            <EmailForm
              submitLabel="Send reset link"
              onSubmit={async (email) => {
                await requestPasswordReset(email);
                setSentTo(email);
              }}
            />
          </>
        )}
      </Card>
    </Page>
  );
}
