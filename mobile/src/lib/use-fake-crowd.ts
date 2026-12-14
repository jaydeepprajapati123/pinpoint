import { useEffect, useState } from "react";
import { destination, type LatLng } from "@pinpoint/core/geo/distance";
import type { MapPerson } from "../components/room-map";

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
    id: `fake-${i}`,
    name: `T${i + 1}`,
    color: COLORS[i % COLORS.length],
    ...destination(center, i * 37 + tick * (3 + (i % 4)), 80 + i * 25),
    accuracy: 15,
    updatedAt: Date.now(),
  }));
}
