"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { displayNameSchema, firstError } from "@pinpoint/core/schemas";
import { friendlyError } from "@pinpoint/core/errors";
import { useAuth } from "./auth-provider";

export function NameForm({
  submitLabel = "Continue",
  initialName = "",
  onSaved,
}: {
  submitLabel?: string;
  initialName?: string;
  onSaved?: () => void;
}) {
  const { saveProfile } = useAuth();
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = displayNameSchema.safeParse(name);
    if (!parsed.success) return setError(firstError(parsed));

    setPending(true);
    setError(null);
    try {
      await saveProfile(parsed.data);
      onSaved?.();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-2" noValidate>
      <Label htmlFor="display-name">Your name</Label>
      <div className="flex gap-2">
        <Input
          id="display-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Priya"
          autoComplete="nickname"
          maxLength={40}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "display-name-error" : undefined}
          autoFocus
        />
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">Shown to people in your rooms. No account needed.</p>
      {error && (
        <p id="display-name-error" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
