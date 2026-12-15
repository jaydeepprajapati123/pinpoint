import { useEffect, useState } from "react";
import { destination, type LatLng } from "@pinpoint/core/geo/distance";
import type { MapPerson } from "@/components/room-map";

export const CROWD_SIZE = 20;
const COLORS = ["#e11d48", "#7c3aed", "#0891b2", "#ca8a04", "#16a34a"];

/** People walking around `center`, only on this phone, to see whether the map keeps up. */
export function useFakeCrowd(count: number, center: LatLng | null): MapPerson[] {
  const [tick, setTick] = useState(0);
  const on = count > 0 && center !== null;
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => setTick((t) => t + 1), 1_000);
    return () => clearInterval(id);
  }, [on]);

  if (!on) return [];
  return Array.from({ length: count }, (_, i) => ({
    userId: `fake-${i}`,
    name: `T ${i + 1}`,
    color: COLORS[i % COLORS.length],
    isMe: false,
    approximate: false,
    location: {
      userId: `fake-${i}`,
      ...destination(center, i * 37 + tick * (3 + (i % 4)), 80 + i * 25),
      accuracy: 15,
      heading: null,
      speed: 3 + i,
      updatedAt: Date.now(),
    },
  }));
}
