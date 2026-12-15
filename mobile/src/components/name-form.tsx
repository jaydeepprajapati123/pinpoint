import { useAuth } from "@pinpoint/core/auth";
import { friendlyError } from "@pinpoint/core/errors";
import { displayNameSchema, firstError } from "@pinpoint/core/schemas";
import { useState } from "react";
import { Button, ErrorText, Field, Hint } from "./ui";

/** Sets the person's name, signing them in as a guest first if needed. */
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

  const submit = async () => {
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
  };

  return (
    <>
      <Field
        label="Your name"
        value={name}
        onChangeText={setName}
        placeholder="e.g. Priya"
        autoComplete="nickname"
        maxLength={40}
        onSubmitEditing={submit}
      />
      <Hint>Shown to people in your rooms.</Hint>
      <ErrorText>{error}</ErrorText>
      <Button onPress={submit} pending={pending}>
        {submitLabel}
      </Button>
    </>
  );
}
