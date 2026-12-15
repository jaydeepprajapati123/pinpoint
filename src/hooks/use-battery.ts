"use client";

import { useEffect, useState } from "react";
import type { BatteryInfo } from "@pinpoint/core/presence";

type BatteryManager = EventTarget & { level: number; charging: boolean };
type NavigatorWithBattery = Navigator & { getBattery?: () => Promise<BatteryManager> };

/** Round to 5 % steps so roommates aren't sent an update for every 1 %. */
const STEP = 0.05;

/**
 * This device's battery level while `enabled`, or null where the browser doesn't tell websites
 * (Safari and Firefox don't support the Battery Status API).
 */
export function useBattery(enabled: boolean): BatteryInfo | null {
  const [info, setInfo] = useState<BatteryInfo | null>(null);

  useEffect(() => {
    const nav = navigator as NavigatorWithBattery;
    if (!enabled || typeof nav.getBattery !== "function") return;
    let battery: BatteryManager | null = null;
    let cancelled = false;
    const read = () => {
      if (!battery || cancelled) return;
      const level = Math.round(battery.level / STEP) * STEP;
      const charging = battery.charging;
      setInfo((prev) => (prev && prev.level === level && prev.charging === charging ? prev : { level, charging }));
    };
    nav
      .getBattery()
      .then((b) => {
        battery = b;
        b.addEventListener("levelchange", read);
        b.addEventListener("chargingchange", read);
        read();
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      battery?.removeEventListener("levelchange", read);
      battery?.removeEventListener("chargingchange", read);
      setInfo(null);
    };
  }, [enabled]);

  return enabled ? info : null;
}
