import { TtlCache } from "@/lib/server/memory";
import { allowRequest } from "@/lib/server/rate-limit";
import { getServerSession } from "@/lib/server/session";
import { nearestHour, weatherRequestSchema, type WeatherPoint, type WeatherResponse } from "@pinpoint/core/weather/weather";

const OPEN_METEO_URL = process.env.OPEN_METEO_URL || "https://api.open-meteo.com/v1/forecast";
const cache = new TtlCache<WeatherPoint>(2000, 30 * 60_000);
const LIMIT_PER_MINUTE = 20;

type Forecast = {
  hourly?: {
    time?: string[];
    temperature_2m?: (number | null)[];
    precipitation_probability?: (number | null)[];
    weather_code?: (number | null)[];
  };
};

/**
 * POST /api/weather  { points: [{ lat, lng, at }] }
 * Forecast for each point at the hour you'd be there (Open-Meteo, free, no key). Done on the server so
 * members' positions go to one place, and answers are cached by ~1 km and hour.
 */
export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session) return Response.json({ error: "unauthorized" }, { status: 401 });

  const parsed = weatherRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid" }, { status: 400 });
  const { points } = parsed.data;

  const keyOf = (p: (typeof points)[number]) =>
    `${p.lat.toFixed(2)},${p.lng.toFixed(2)},${Math.round(p.at / 3600_000)}`;
  const missing = points.filter((p) => !cache.get(keyOf(p)));

  if (missing.length > 0) {
    if (!(await allowRequest(session, "weather", LIMIT_PER_MINUTE, 60))) {
      return Response.json({ error: "rate_limited" }, { status: 429 });
    }
    const url = new URL(OPEN_METEO_URL);
    url.searchParams.set("latitude", missing.map((p) => p.lat.toFixed(3)).join(","));
    url.searchParams.set("longitude", missing.map((p) => p.lng.toFixed(3)).join(","));
    url.searchParams.set("hourly", "temperature_2m,precipitation_probability,weather_code");
    url.searchParams.set("forecast_days", "8");
    url.searchParams.set("timezone", "GMT");
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
      if (!res.ok) throw new Error(`Open-Meteo ${res.status}`);
      const body = (await res.json()) as Forecast | Forecast[];
      const forecasts = Array.isArray(body) ? body : [body];
      missing.forEach((p, i) => {
        const h = forecasts[i]?.hourly;
        const idx = h?.time ? nearestHour(h.time, p.at) : -1;
        cache.set(keyOf(p), {
          at: p.at,
          tempC: idx >= 0 ? (h?.temperature_2m?.[idx] ?? null) : null,
          precipProb: idx >= 0 ? (h?.precipitation_probability?.[idx] ?? null) : null,
          code: idx >= 0 ? (h?.weather_code?.[idx] ?? null) : null,
        });
      });
    } catch (err) {
      console.error("Weather: forecast failed:", err);
      return Response.json({ error: "unavailable" }, { status: 503 });
    }
  }

  const result: WeatherResponse = {
    points: points.map((p) => ({ ...(cache.get(keyOf(p)) as WeatherPoint), at: p.at })),
  };
  return Response.json(result);
}
