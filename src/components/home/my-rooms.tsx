"use client";

import Link from "next/link";
import { ArrowRight, Crown } from "lucide-react";
import { useEffect, useState } from "react";
import { formatAgo } from "@pinpoint/core/geo/freshness";
import { formatRoomCode, roomPath } from "@pinpoint/core/room-code";
import { fetchMyRooms, type MyRoom } from "@pinpoint/core/rooms";
import { toDeviceTime } from "@pinpoint/core/server-clock";

export function MyRooms({ userId }: { userId: string }) {
  const [rooms, setRooms] = useState<MyRoom[] | null>(null);
  // Read once per render pass; "active 3 h ago" doesn't need to tick.
  const [now] = useState(() => Date.now());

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
    <section className="flex flex-col gap-3" aria-labelledby="my-rooms-heading">
      <h2 id="my-rooms-heading" className="px-1 text-[15px] font-semibold tracking-tight">
        Your rooms
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {rooms.map(({ room, role }) => (
          <li key={room.id}>
            <Link
              href={roomPath(room.code)}
              className="group flex h-full flex-col gap-3 rounded-3xl bg-muted/60 p-4 transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <span className="flex items-start gap-2">
                <span className="min-w-0 flex-1 text-base leading-snug font-semibold tracking-tight break-words">
                  {room.name}
                </span>
                {role === "owner" && <Crown className="mt-0.5 size-4 shrink-0 text-amber-500" aria-label="You own this room" />}
              </span>
              <span className="mt-auto flex items-center gap-2 text-xs text-muted-foreground">
                <span className="font-mono tracking-wider">{formatRoomCode(room.code)}</span>
                {room.last_active_at && <span>· active {formatAgo(toDeviceTime(Date.parse(room.last_active_at)), now)}</span>}
                <span className="ml-auto flex size-8 items-center justify-center rounded-full bg-card text-foreground transition-transform duration-200 ease-spring group-hover:translate-x-0.5">
                  <ArrowRight className="size-4" aria-hidden />
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
