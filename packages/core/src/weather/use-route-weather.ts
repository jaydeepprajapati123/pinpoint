"use client";

import { useEffect, useState } from "react";
import { postToApi } from "@pinpoint/core/api";
import {
  FORECAST_HORIZON_MS,
  weatherKind,
  weatherResponseSchema,
  weatherSamples,
  type WeatherKind,
  type WeatherPoint,
} from "./weather";

export const WET_KINDS: WeatherKind[] = ["rain", "storm", "snow"];
/** A chance of rain (%) worth mentioning even when the forecast itself is dry. */
const LIKELY_RAIN = 60;

export type RouteWeather =
  | { status: "loading" }
  /** Nothing to show: no forecast that far ahead, or it couldn't be loaded. */
  | { status: "none" }
  | { status: "ready"; points: WeatherPoint[]; warning: string | null };

/** "Rain likely around 14:30." for the first wet point, or null. */
export function wetWarning(points: WeatherPoint[]): string | null {
  const wet = points.find(
    (p) => WET_KINDS.includes(weatherKind(p.code).kind) || (p.precipProb ?? 0) >= LIKELY_RAIN,
  );
  if (!wet) return null;
  const { kind, label } = weatherKind(wet.code);
  return `${WET_KINDS.includes(kind) ? label : "Rain"} likely around ${weatherTime(wet.at)}.`;
}

export function weatherTime(at: number): string {
  return new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

async function fetchRouteWeather(samples: ReturnType<typeof weatherSamples>, signal: AbortSignal): Promise<RouteWeather> {
  const res = await postToApi("/api/weather", { points: samples }, signal);
  if (!res.ok) return { status: "none" };
  const parsed = weatherResponseSchema.safeParse(await res.json());
  const points = parsed.success ? parsed.data.points.filter((p) => p.code !== null || p.tempC !== null) : [];
  return points.length > 0 ? { status: "ready", points, warning: wetWarning(points) } : { status: "none" };
}

/** The forecast along a route, at the times you'd pass. `nonce` changes with every new route. */
export function useRouteWeather(coordinates: [number, number][], durationS: number, nonce: number): RouteWeather {
  const [state, setState] = useState<{ nonce: number; weather: RouteWeather } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const samples = weatherSamples(coordinates, durationS, Date.now());
    const last = samples.at(-1);
    const beyondForecast = !last || last.at - Date.now() > FORECAST_HORIZON_MS;
    (beyondForecast ? Promise.resolve<RouteWeather>({ status: "none" }) : fetchRouteWeather(samples, controller.signal))
      .catch((): RouteWeather => ({ status: "none" }))
      .then((weather) => {
        if (!controller.signal.aborted) setState({ nonce, weather });
      });
    return () => controller.abort();
    // The route's nonce stands for its geometry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nonce]);

  return state?.nonce === nonce ? state.weather : { status: "loading" };
}
