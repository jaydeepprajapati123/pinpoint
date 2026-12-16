import type { Freshness } from "@pinpoint/core/geo/freshness";
import { initials } from "@pinpoint/core/members";
import { isLowBattery, type BatteryInfo } from "@pinpoint/core/presence";
import { Text, View } from "react-native";
import { batteryPercent } from "./battery-level";

/** Slower than this (m/s, ~2 km/h) there's no heading arrow: GPS heading is noise at rest. */
const MIN_SPEED_FOR_HEADING = 0.6;
/** From this speed (m/s, ~8 km/h) the marker shows it. */
const MIN_SPEED_FOR_TAG = 2.2;

const RING: Record<Freshness, string> = { live: "bg-live", recent: "bg-stale", stale: "bg-stale" };

/** A member on the map: a bubble in their colour, ringed green while their position is live and red during an SOS. */
export function MemberMarker({
  name,
  color,
  heading,
  speed,
  freshness,
  approximate,
  sos,
  battery,
}: {
  name: string;
  color: string;
  /** Degrees clockwise from the top of the screen. */
  heading: number | null;
  speed: number | null;
  freshness: Freshness;
  approximate: boolean;
  sos: boolean;
  battery: BatteryInfo | undefined;
}) {
  // An SOS stays in full view, however old the position.
  const stale = freshness === "stale" && !sos;
  const moving = !stale && speed !== null;
  const kmh = moving && speed >= MIN_SPEED_FOR_TAG ? Math.round(speed * 3.6) : null;
  return (
    // Android cuts off anything outside a marker's own box, so the arrow and speed need to fit in it.
    <View className={`size-[84px] items-center justify-center ${stale ? "opacity-60" : ""}`}>
      {heading !== null && moving && speed >= MIN_SPEED_FOR_HEADING && (
        <View className="absolute inset-0 items-center" style={{ transform: [{ rotate: `${heading}deg` }] }}>
          <View
            className="mt-1 size-0 border-x-[7px] border-b-[10px] border-x-transparent"
            style={{ borderBottomColor: color }}
          />
        </View>
      )}
      {approximate && (
        <View className="absolute size-[62px] rounded-full border-2 border-dashed" style={{ borderColor: color }} />
      )}
      <View className={`size-[50px] items-center justify-center rounded-full ${sos ? "bg-sos" : RING[freshness]}`}>
        <View
          className="size-11 items-center justify-center rounded-full border-[3px] border-white"
          style={{ backgroundColor: color }}
        >
          <Text allowFontScaling={false} className="text-[15px] font-bold text-white">
            {initials(name)}
          </Text>
        </View>
      </View>
      {battery && isLowBattery(battery) && (
        <View className="absolute right-0 top-1 rounded-full border border-white bg-red-600 px-1.5 py-0.5">
          <Text allowFontScaling={false} className="text-[10px] font-bold text-white">
            {batteryPercent(battery)}
          </Text>
        </View>
      )}
      {sos ? (
        <View className="absolute bottom-0 rounded-full border border-white bg-red-600 px-2 py-0.5">
          <Text allowFontScaling={false} className="text-[11px] font-black text-white">
            SOS
          </Text>
        </View>
      ) : (
        kmh !== null && (
          <View className="absolute bottom-0 rounded-full bg-foreground px-2 py-0.5">
            <Text allowFontScaling={false} className="text-[10px] font-semibold text-background">
              {kmh} km/h
            </Text>
          </View>
        )
      )}
    </View>
  );
}

/** Several members close together, shown as one. */
export function ClusterMarker({ people }: { people: { name: string; color: string }[] }) {
  const shown = people.slice(0, 2);
  return (
    <View className="flex-row items-center">
      {shown.map((p, i) => (
        <View
          key={i}
          className={`size-[42px] items-center justify-center rounded-full border-[3px] border-white ${i > 0 ? "-ml-4" : ""}`}
          style={{ backgroundColor: p.color }}
        >
          <Text allowFontScaling={false} className="text-sm font-bold text-white">
            {initials(p.name)}
          </Text>
        </View>
      ))}
      {people.length > shown.length && (
        <View className="-ml-3 size-7 items-center justify-center self-end rounded-full border-2 border-white bg-foreground">
          <Text allowFontScaling={false} className="text-[11px] font-bold text-background">
            +{people.length - shown.length}
          </Text>
        </View>
      )}
    </View>
  );
}
