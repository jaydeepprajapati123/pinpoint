// Joins a room as a simulated member who shares a moving location. Handy for testing the live map
// without a second device. Creates an anonymous user in your Supabase project.
//
//   node --env-file=.env.local scripts/simulate-member.mjs <ROOM-CODE> [--name "Test Bot"] [--seconds 60]
//                                                         [--lat 15.49 --lng 73.82] [--pin "Meet here"] [--leave]
//
// It logs what it receives on the room channel (positions and presence), so it also checks delivery
// in the other direction. --pin drops a shared pin at the starting point. On exit it turns sharing off,
// and with --leave also leaves the room (which deletes its pins).
import { createClient } from "@supabase/supabase-js";
import { parseArgs } from "node:util";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    name: { type: "string", default: "Test Bot" },
    seconds: { type: "string", default: "60" },
    lat: { type: "string" },
    lng: { type: "string" },
    pin: { type: "string" },
    leave: { type: "boolean", default: false },
  },
});

const code = positionals[0];
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!code || !url || !key) {
  console.error("Usage: node --env-file=.env.local scripts/simulate-member.mjs <ROOM-CODE> [options]");
  process.exit(1);
}

const log = (...args) => console.log(new Date().toISOString().slice(11, 19), ...args);
const must = ({ data, error }, what) => {
  if (error) throw new Error(`${what}: ${error.message}`);
  return data;
};

const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: true } });

const { user } = must(await supabase.auth.signInAnonymously(), "anonymous sign-in");
must(await supabase.rpc("set_profile", { p_display_name: values.name }), "set_profile");
const joined = must(await supabase.rpc("join_room", { p_code: code }), "join_room");
if (joined.status !== "ok") throw new Error(`join_room: ${joined.status}`);
const roomId = joined.room_id;
log(`joined ${joined.code} as "${values.name}" (${user.id})`);

must(
  await supabase.from("room_members").update({ is_sharing: true }).eq("room_id", roomId).eq("user_id", user.id),
  "turn sharing on",
);

// Start next to someone already sharing, or at --lat/--lng, or in Panaji.
const others = must(await supabase.from("member_locations").select("lat, lng").eq("room_id", roomId), "load");
let lat = Number(values.lat ?? others[0]?.lat ?? 15.4989) + (values.lat ? 0 : 0.003);
let lng = Number(values.lng ?? others[0]?.lng ?? 73.8278) + (values.lng ? 0 : 0.003);

await supabase.realtime.setAuth();
const channel = supabase
  .channel(`room:${roomId}`, { config: { private: true, presence: { key: user.id, enabled: true } } })
  .on("broadcast", { event: "location" }, ({ payload }) => {
    if (payload.user_id !== user.id) log(`recv location  ${payload.user_id.slice(0, 8)} ${payload.lat.toFixed(5)},${payload.lng.toFixed(5)}`);
  })
  .on("broadcast", { event: "location_removed" }, ({ payload }) => log(`recv removed   ${payload.user_id.slice(0, 8)}`))
  .on("broadcast", { event: "pin_upserted" }, ({ payload }) => log(`recv pin       "${payload.title}" (${payload.visibility})`))
  .on("broadcast", { event: "pin_removed" }, ({ payload }) => log(`recv pin gone  ${payload.id.slice(0, 8)}`))
  .on("presence", { event: "sync" }, () => log(`presence       ${Object.keys(channel.presenceState()).map((k) => k.slice(0, 8)).join(", ")}`))
  .subscribe((status, err) => {
    log(`channel        ${status}${err ? ` (${err.message})` : ""}`);
    if (status === "SUBSCRIBED") void channel.track({ online_at: new Date().toISOString() });
  });

if (values.pin) {
  const pin = must(
    await supabase
      .from("pins")
      .insert({ room_id: roomId, lat, lng, title: values.pin, message: `Dropped by ${values.name}`, icon: "flag", color: "#a855f7", visibility: "room" })
      .select("id")
      .single(),
    "add pin",
  );
  log(`added pin      "${values.pin}" (${pin.id.slice(0, 8)})`);
}

// Walk north-east at ~6 m/s, one update every 4 s.
const STEP_M = 25;
const HEADING = 60;
const timer = setInterval(async () => {
  lat += (STEP_M * Math.cos((HEADING * Math.PI) / 180)) / 111_320;
  lng += (STEP_M * Math.sin((HEADING * Math.PI) / 180)) / (111_320 * Math.cos((lat * Math.PI) / 180));
  const { data, error } = await supabase.rpc("update_my_location", {
    p_room_id: roomId,
    p_lat: lat,
    p_lng: lng,
    p_accuracy_m: 15,
    p_heading: HEADING,
    p_speed_mps: STEP_M / 4,
  });
  log(error ? `send failed    ${error.message}` : `sent           ${lat.toFixed(5)},${lng.toFixed(5)}${data ? "" : " (dropped)"}`);
  // Sharing was turned off for us, or we're no longer in the room (removed, room closed): stop.
  if (error?.message.includes("not_sharing")) {
    log("no longer sharing in this room; stopping");
    void stop();
  }
}, 4_000);

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  clearInterval(timer);
  await supabase.from("room_members").update({ is_sharing: false }).eq("room_id", roomId).eq("user_id", user.id);
  if (values.leave) await supabase.rpc("leave_room", { p_room_id: roomId });
  await supabase.removeChannel(channel);
  log(values.leave ? "stopped sharing and left the room" : "stopped sharing");
  process.exit(0);
}
process.on("SIGINT", stop);
setTimeout(stop, Number(values.seconds) * 1000);
