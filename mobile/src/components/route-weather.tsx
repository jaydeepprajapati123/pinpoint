import { useRouteWeather, weatherTime } from "@pinpoint/core/weather/use-route-weather";
import { weatherKind, type WeatherKind } from "@pinpoint/core/weather/weather";
import type { LucideIcon } from "lucide-react-native";
import Cloud from "lucide-react-native/icons/cloud";
import CloudDrizzle from "lucide-react-native/icons/cloud-drizzle";
import CloudFog from "lucide-react-native/icons/cloud-fog";
import CloudLightning from "lucide-react-native/icons/cloud-lightning";
import CloudRain from "lucide-react-native/icons/cloud-rain";
import CloudSnow from "lucide-react-native/icons/cloud-snow";
import CloudSun from "lucide-react-native/icons/cloud-sun";
import Sun from "lucide-react-native/icons/sun";
import { Text, View } from "react-native";
import { Icon } from "./icon";
import { Hint } from "./ui";

const ICON: Record<WeatherKind, LucideIcon> = {
  clear: Sun,
  partly: CloudSun,
  cloudy: Cloud,
  fog: CloudFog,
  drizzle: CloudDrizzle,
  rain: CloudRain,
  snow: CloudSnow,
  storm: CloudLightning,
};
/** Smaller chances of rain aren't worth the space. */
const RAIN_SHOWN_FROM = 20;

/** The forecast now, on arrival and, on longer trips, in between. */
export function RouteWeather({
  coordinates,
  durationS,
  nonce,
}: {
  coordinates: [number, number][];
  durationS: number;
  nonce: number;
}) {
  const weather = useRouteWeather(coordinates, durationS, nonce);
  if (weather.status === "loading") return <Hint>Checking the weather on the way…</Hint>;
  if (weather.status === "none") return null;

  return (
    <View className="gap-2">
      <Text accessibilityRole="header" className="text-base font-semibold text-foreground">
        Weather on the way
      </Text>
      <View className="flex-row gap-2">
        {weather.points.map((p, i, all) => {
          const { kind, label } = weatherKind(p.code);
          const when = i === 0 ? "Now" : i === all.length - 1 ? "Arrival" : weatherTime(p.at);
          const temperature = p.tempC === null ? "–" : `${Math.round(p.tempC)}°`;
          const rain = p.precipProb !== null && p.precipProb >= RAIN_SHOWN_FROM ? `${p.precipProb}%` : null;
          return (
            <View
              key={i}
              accessible
              accessibilityLabel={`${when}: ${label}, ${temperature}${rain ? `, ${rain} chance of rain` : ""}`}
              className="flex-1 items-center gap-0.5 rounded-2xl bg-muted px-1 py-2"
            >
              <Text className="text-xs text-muted-foreground" numberOfLines={1}>
                {when}
              </Text>
              <Icon as={ICON[kind]} />
              <Text className="text-sm font-semibold text-foreground">{temperature}</Text>
              {rain && <Text className="text-xs text-primary">{rain}</Text>}
            </View>
          );
        })}
      </View>
      {weather.warning && <Text className="text-sm font-medium text-primary">{weather.warning}</Text>}
      <Hint>Forecast by Open-Meteo</Hint>
    </View>
  );
}
