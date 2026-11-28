"use client";

import { Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Droplets, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import {
  FORECAST_HORIZON_MS,
  weatherKind,
  weatherResponseSchema,
  weatherSamples,
  type WeatherKind,
  type WeatherPoint,
} from "@/lib/weather/weather";
import { cn } from "@/lib/utils";

const ICONS: Record<WeatherKind, typeof Sun> = {
  clear: Sun,
  partly: CloudSun,
  cloudy: Cloud,
  fog: CloudFog,
  drizzle: CloudDrizzle,
  rain: CloudRain,
  snow: CloudSnow,
  storm: CloudLightning,
};
const WET: WeatherKind[] = ["rain", "storm", "snow"];

type State = { nonce: number; points: WeatherPoint[] } | { nonce: number; error: true } | null;

/** Forecast at the start, the end and (for longer trips) points in between, at the time you'd pass. */
export function WeatherAlongRoute({
  coordinates,
  durationS,
  nonce,
}: {
  coordinates: [number, number][];
  durationS: number;
  /** Changes with every new route. */
  nonce: number;
}) {
  const [state, setState] = useState<State>(null);

  useEffect(() => {
    const samples = weatherSamples(coordinates, durationS, Date.now());
    if (samples.length === 0 || samples[samples.length - 1].at - Date.now() > FORECAST_HORIZON_MS) return;
    const controller = new AbortController();
    fetch("/api/weather", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ points: samples }),
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((body) => {
        const parsed = weatherResponseSchema.safeParse(body);
        setState(parsed.success ? { nonce, points: parsed.data.points } : { nonce, error: true });
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ nonce, error: true });
      });
    return () => controller.abort();
    // The route's nonce identifies its geometry; no need to compare coordinate arrays.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nonce]);

  if (!state || state.nonce !== nonce) {
    return <p className="text-xs text-muted-foreground">Checking the weather on the way…</p>;
  }
  if ("error" in state) return null;
  const points = state.points.filter((p) => p.code !== null || p.tempC !== null);
  if (points.length === 0) return null;

  const wet = points.find((p) => WET.includes(weatherKind(p.code).kind) || (p.precipProb ?? 0) >= 60);

  return (
    <section className="flex flex-col gap-1.5" aria-label="Weather on the way">
      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Weather on the way</h3>
      <ol className="flex gap-1.5 overflow-x-auto">
        {points.map((p, i) => {
          const { kind, label } = weatherKind(p.code);
          const Icon = ICONS[kind];
          const name = i === 0 ? "Now" : i === points.length - 1 ? "Arrival" : time(p.at);
          return (
            <li
              key={i}
              className={cn(
                "flex min-w-16 flex-1 flex-col items-center gap-0.5 rounded-xl bg-muted px-2 py-1.5 text-center",
                WET.includes(kind) && "bg-sky-100 dark:bg-sky-950",
              )}
              title={`${label}${p.precipProb !== null ? `, ${p.precipProb}% chance of rain` : ""}`}
            >
              <span className="text-[11px] text-muted-foreground">{name}</span>
              <Icon className="size-5" aria-label={label} />
              <span className="text-sm font-semibold tabular-nums">
                {p.tempC !== null ? `${Math.round(p.tempC)}°` : "–"}
              </span>
              {p.precipProb !== null && p.precipProb >= 20 && (
                <span className="flex items-center text-[11px] text-sky-700 tabular-nums dark:text-sky-300">
                  <Droplets className="size-3" aria-hidden />
                  {p.precipProb}%
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {wet && (
        <p className="text-xs text-sky-800 dark:text-sky-300">
          {weatherKind(wet.code).label === "Unknown" ? "Rain" : weatherKind(wet.code).label} likely around {time(wet.at)}.
        </p>
      )}
      <p className="text-[11px] text-muted-foreground">Forecast by Open-Meteo</p>
    </section>
  );
}

function time(at: number) {
  return new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
