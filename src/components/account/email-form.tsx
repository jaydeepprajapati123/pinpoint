"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { friendlyError } from "@pinpoint/core/errors";
import { emailSchema, firstError } from "@pinpoint/core/schemas";

/** Single email field. Used to save a guest account and to request a password reset. */
export function EmailForm({
  submitLabel,
  pendingLabel,
  initialEmail = "",
  onSubmit,
}: {
  submitLabel: string;
  pendingLabel: string;
  initialEmail?: string;
  onSubmit: (email: string) => Promise<void>;
}) {
  const [email, setEmail] = useState(initialEmail);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) return setError(firstError(parsed));

    setPending(true);
    setError(null);
    try {
      await onSubmit(parsed.data);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-2" noValidate>
      <Label htmlFor="email">Email</Label>
      <Input
        id="email"
        type="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="you@example.com"
        autoComplete="email"
        inputMode="email"
        aria-invalid={Boolean(error)}
        aria-describedby={error ? "email-error" : undefined}
      />
      {error && (
        <p id="email-error" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={pending} className="mt-1">
        {pending ? pendingLabel : submitLabel}
      </Button>
    </form>
  );
}
