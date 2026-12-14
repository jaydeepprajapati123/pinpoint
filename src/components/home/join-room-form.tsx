"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatRoomCode, roomPath } from "@pinpoint/core/room-code";
import { firstError, roomCodeSchema } from "@pinpoint/core/schemas";

/** Validates the code locally, then lets the room page do the actual join. */
export function JoinRoomForm() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = roomCodeSchema.safeParse(code);
    if (!parsed.success) return setError(firstError(parsed));
    router.push(roomPath(parsed.data));
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-2" noValidate>
      <Label htmlFor="room-code">Have a code?</Label>
      <div className="flex gap-2">
        <Input
          id="room-code"
          value={code}
          onChange={(e) => {
            setCode(formatRoomCode(e.target.value).slice(0, 9));
            setError(null);
          }}
          placeholder="ABCD-2345"
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          inputMode="text"
          className="h-12 min-w-0 flex-1 rounded-2xl px-4 font-mono text-base tracking-widest uppercase"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "room-code-error" : undefined}
        />
        <Button type="submit" variant="secondary" className="h-12 shrink-0 rounded-full px-5 text-base font-semibold">
          Join
        </Button>
      </div>
      {error && (
        <p id="room-code-error" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
