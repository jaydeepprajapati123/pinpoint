"use client";

import Link from "next/link";
import { ChevronRight, Crown } from "lucide-react";
import { useEffect, useState } from "react";
import { formatRoomCode, roomPath } from "@/lib/room-code";
import { fetchMyRooms, type MyRoom } from "@/lib/rooms";

export function MyRooms({ userId }: { userId: string }) {
  const [rooms, setRooms] = useState<MyRoom[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchMyRooms(userId)
      .then((data) => !cancelled && setRooms(data))
      .catch(() => !cancelled && setRooms([]));
    return () => {
      cancelled = true;
    };
  }, [userId]);

  if (!rooms || rooms.length === 0) return null;

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-medium text-muted-foreground">Your rooms</h2>
      <ul className="divide-y rounded-xl ring-1 ring-foreground/10">
        {rooms.map(({ room, role }) => (
          <li key={room.id}>
            <Link
              href={roomPath(room.code)}
              className="flex items-center gap-3 px-4 py-3 text-sm transition-colors hover:bg-muted"
            >
              <span className="min-w-0 flex-1 truncate font-medium">{room.name}</span>
              {role === "owner" && <Crown className="size-4 text-amber-500" aria-label="You own this room" />}
              <span className="font-mono text-xs text-muted-foreground">{formatRoomCode(room.code)}</span>
              <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
