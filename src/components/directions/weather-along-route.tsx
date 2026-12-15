"use client";

import { Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Droplets, Sun } from "lucide-react";
import { useRouteWeather, weatherTime, WET_KINDS } from "@pinpoint/core/weather/use-route-weather";
import { weatherKind, type WeatherKind } from "@pinpoint/core/weather/weather";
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
  const weather = useRouteWeather(coordinates, durationS, nonce);
  if (weather.status === "loading") {
    return <p className="text-xs text-muted-foreground">Checking the weather on the way…</p>;
  }
  if (weather.status === "none") return null;
  const { points, warning } = weather;

  return (
    <section className="flex flex-col gap-1.5" aria-label="Weather on the way">
      <h3 className="text-sm font-semibold text-foreground">Weather on the way</h3>
      <ol className="flex gap-1.5 overflow-x-auto">
        {points.map((p, i) => {
          const { kind, label } = weatherKind(p.code);
          const Icon = ICONS[kind];
          const name = i === 0 ? "Now" : i === points.length - 1 ? "Arrival" : weatherTime(p.at);
          return (
            <li
              key={i}
              className={cn(
                "flex min-w-16 flex-1 flex-col items-center gap-0.5 rounded-xl bg-muted px-2 py-1.5 text-center",
                WET_KINDS.includes(kind) && "bg-sky-100 dark:bg-sky-950",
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
      {warning && <p className="text-xs text-sky-800 dark:text-sky-300">{warning}</p>}
      <p className="text-[11px] text-muted-foreground">Forecast by Open-Meteo</p>
    </section>
  );
}
