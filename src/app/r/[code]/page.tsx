import type { Metadata } from "next";
import { Suspense } from "react";
import { RoomView } from "@/components/room/room-view";
import { RoomSkeleton } from "@/components/room/room-skeleton";

export const metadata: Metadata = { title: "Room" };

export default function RoomPage({ params }: PageProps<"/r/[code]">) {
  return (
    <Suspense fallback={<RoomSkeleton />}>
      <RoomLoader params={params} />
    </Suspense>
  );
}

async function RoomLoader({ params }: { params: PageProps<"/r/[code]">["params"] }) {
  const { code } = await params;
  // Keyed so that following a different room code starts from a fresh join.
  return <RoomView key={code} code={code} />;
}
