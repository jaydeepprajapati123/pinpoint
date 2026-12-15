import { friendlyError } from "@pinpoint/core/errors";
import { emailSchema, firstError } from "@pinpoint/core/schemas";
import { useState } from "react";
import { Button, EmailField, ErrorText } from "./ui";

/** One email field: saves a guest account, or asks for a password reset. */
export function EmailForm({
  submitLabel,
  onSubmit,
}: {
  submitLabel: string;
  onSubmit: (email: string) => Promise<void>;
}) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const submit = async () => {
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
  };

  return (
    <>
      <EmailField value={email} onChangeText={setEmail} onSubmitEditing={submit} />
      <ErrorText>{error}</ErrorText>
      <Button onPress={submit} pending={pending}>
        {submitLabel}
      </Button>
    </>
  );
}
