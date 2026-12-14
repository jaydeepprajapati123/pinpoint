import { formatRoomCode, roomPath } from "@pinpoint/core/room-code";
import { firstError, roomCodeSchema } from "@pinpoint/core/schemas";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Button, ErrorText, Field } from "./ui";

/** Checks the code's format, then lets the room screen do the actual join. */
export function JoinForm() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const parsed = roomCodeSchema.safeParse(code);
    if (!parsed.success) return setError(firstError(parsed));
    setCode("");
    router.push(roomPath(parsed.data) as `/r/${string}`);
  };

  return (
    <>
      <Field
        label="Room code"
        value={code}
        onChangeText={(text) => {
          setCode(formatRoomCode(text).slice(0, 9));
          setError(null);
        }}
        placeholder="ABCD-2345"
        autoCapitalize="characters"
        autoComplete="off"
        autoCorrect={false}
        onSubmitEditing={submit}
      />
      <ErrorText>{error}</ErrorText>
      <Button variant="secondary" onPress={submit}>
        Join
      </Button>
    </>
  );
}
