import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join as joinPath } from "node:path";
import assert from "node:assert/strict";

// Runs every migration against in-memory Postgres (PGlite) with a minimal Supabase stub,
// then exercises the RPCs and RLS policies as different users.
const migrationsDir = fileURLToPath(new URL("../migrations/", import.meta.url));
const migration = readdirSync(migrationsDir)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => readFileSync(joinPath(migrationsDir, f), "utf8"))
  .join("\n");
const db = new PGlite({ extensions: { pgcrypto } });

// --- Minimal Supabase environment stub ---
await db.exec(`
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (
    id uuid primary key,
    is_anonymous boolean not null default false,
    created_at timestamptz not null default now(),
    last_sign_in_at timestamptz default now()
  );
  create table auth.sessions (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users (id) on delete cascade,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
  );
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  create schema extensions;
  grant usage on schema extensions to anon, authenticated;
  grant usage on schema public to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  create publication supabase_realtime;

  -- Realtime: realtime.send() writes to realtime.messages, and channel joins are authorized by
  -- RLS on that table with realtime.topic() set to the channel's topic.
  create schema realtime;
  grant usage on schema realtime to anon, authenticated;
  create table realtime.messages (
    id bigint generated always as identity primary key,
    topic text not null, extension text not null, event text, payload jsonb, private boolean
  );
  alter table realtime.messages enable row level security;
  grant select, insert on realtime.messages to authenticated;
  create function realtime.topic() returns text language sql stable as
    $$ select nullif(current_setting('realtime.topic', true), '') $$;
  grant execute on function realtime.topic() to authenticated;
  create function realtime.send(jsonb, text, text, boolean default true) returns void language sql as
    $$ insert into realtime.messages (topic, extension, event, payload, private) values ($3, 'broadcast', $2, $1, $4) $$;

  -- pg_net: queues a request and later stores its answer. Here the requests are only kept.
  create schema net;
  create table net.sent (id bigint generated always as identity primary key, url text, body jsonb);
  create table net._http_response (id bigint, status_code int, content text);
  create function net.http_post(
    url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}',
    timeout_milliseconds int default 5000
  ) returns bigint language sql as
    $$ insert into net.sent (url, body) values ($1, $2) returning id $$;
`);
await db.exec(migration);

const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";
const C = "00000000-0000-0000-0000-00000000000c";
await db.exec(`insert into auth.users values ('${A}'), ('${B}'), ('${C}')`);

/** Runs as a user inside a Realtime channel authorization check for `topic`. */
async function onTopic(uid, topic, sql, params = []) {
  await db.exec(`select set_config('realtime.topic', '${topic}', false)`);
  try {
    return await as(uid, sql, params);
  } finally {
    await db.exec(`select set_config('realtime.topic', '', false)`);
  }
}
async function as(uid, sql, params = []) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false);`);
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec(`reset role;`);
  }
}
async function rejects(promise, pattern, label) {
  try {
    await promise;
  } catch (e) {
    assert.match(e.message, pattern, label);
    return console.log("ok  -", label);
  }
  throw new Error(`expected rejection: ${label}`);
}
const ok = (label) => console.log("ok  -", label);

await rejects(as(A, `select * from create_room('x')`), /profile_required/, "create_room needs a profile");

const pa = await as(A, `select * from set_profile('  Alice ')`);
assert.equal(pa.rows[0].display_name, "Alice");
assert.match(pa.rows[0].avatar_color, /^#[0-9a-f]{6}$/);
ok("set_profile trims name and assigns color");
await as(A, `select * from set_profile('Alice B')`);
assert.equal((await as(A, `select display_name from profiles where id = $1`, [A])).rows[0].display_name, "Alice B");
ok("set_profile renames");

await as(B, `select set_profile('Bob')`);
await as(C, `select set_profile('Carol')`);

const room = (await as(A, `select * from create_room('Goa trip')`)).rows[0];
assert.match(room.code, /^[A-HJKMNP-Z2-9]{8}$/);
ok(`create_room -> code ${room.code}`);
const aMembers = await as(A, `select role from room_members where room_id = $1`, [room.id]);
assert.deepEqual(aMembers.rows, [{ role: "owner" }]);
ok("creator is owner member");

assert.equal((await as(B, `select * from rooms`)).rows.length, 0);
assert.equal((await as(B, `select * from profiles`)).rows.length, 1);
ok("non-member sees no rooms and only own profile");
await rejects(as(B, `select * from join_attempts`), /permission denied/, "join_attempts hidden");

const dashed = room.code.toLowerCase().slice(0, 4) + "-" + room.code.toLowerCase().slice(4);
const join = (await as(B, `select join_room($1) as r`, [dashed])).rows[0].r;
assert.equal(join.status, "ok");
assert.equal(join.room_id, room.id);
ok("join_room accepts lowercase + dash");
const again = (await as(B, `select join_room($1) as r`, [room.code])).rows[0].r;
assert.equal(again.status, "ok");
ok("join_room is idempotent");
assert.equal((await as(B, `select * from rooms`)).rows.length, 1);
assert.equal((await as(B, `select * from room_members`)).rows.length, 2);
assert.equal((await as(B, `select * from profiles`)).rows.length, 2);
ok("member sees room, members, roommate profiles");

const embed = await as(
  B,
  `select m.user_id, p.display_name from room_members m join profiles p on p.id = m.user_id where m.room_id = $1`,
  [room.id],
);
assert.equal(embed.rows.length, 2);

await rejects(
  as(B, `update room_members set role = 'owner' where user_id = $1`, [B]),
  /permission denied/,
  "member cannot promote self",
);
await as(B, `update room_members set is_sharing = true where room_id = $1 and user_id = $2`, [room.id, B]);
assert.equal((await as(A, `select is_sharing from room_members where user_id = $1`, [B])).rows[0].is_sharing, true);
ok("member can toggle own is_sharing");
await as(B, `update room_members set is_sharing = true where room_id = $1 and user_id = $2`, [room.id, A]);
assert.equal((await as(A, `select is_sharing from room_members where user_id = $1`, [A])).rows[0].is_sharing, false);
ok("member cannot toggle someone else's is_sharing");

await as(B, `delete from room_members where user_id = $1`, [A]);
await as(B, `delete from rooms where id = $1`, [room.id]);
assert.equal((await as(A, `select * from room_members where room_id = $1`, [room.id])).rows.length, 2);
assert.equal((await as(A, `select * from rooms`)).rows.length, 1);
ok("member cannot remove others or delete room");

await rejects(as(B, `select regenerate_room_code($1)`, [room.id]), /not_room_owner/, "only owner regenerates");
const newCode = (await as(A, `select regenerate_room_code($1) as c`, [room.id])).rows[0].c;
assert.notEqual(newCode, room.code);
assert.equal((await as(C, `select join_room($1) as r`, [room.code])).rows[0].r.status, "not_found");
assert.equal((await as(C, `select join_room($1) as r`, [newCode])).rows[0].r.status, "ok");
ok("regenerated code: old fails, new works");

await as(A, `delete from room_members where room_id = $1 and user_id = $2`, [room.id, C]);
assert.equal((await as(C, `select * from rooms`)).rows.length, 0);
ok("owner removes member; removed member loses access");

for (let i = 0; i < 9; i++) {
  assert.equal((await as(C, `select join_room('ZZZZZZZZ') as r`)).rows[0].r.status, "not_found");
}
assert.equal((await as(C, `select join_room($1) as r`, [newCode])).rows[0].r.status, "rate_limited");
ok("10 failed joins in 10 min -> rate_limited (even for a valid code)");

await rejects(as(A, `select delete_stale_rooms()`), /permission denied/, "delete_stale_rooms not callable by users");
await rejects(as(A, `select generate_room_code()`), /permission denied/, "generate_room_code not callable by users");
await rejects(as(A, `select require_profile()`), /permission denied/, "require_profile not callable by users");
await rejects(
  as(A, `insert into rooms (code, name, owner_id) values ('ABCDEFGH', 'x', $1)`, [A]),
  /permission denied/,
  "no direct room inserts",
);

await as(A, `select leave_room($1)`, [room.id]);
const after = (await as(B, `select owner_id from rooms where id = $1`, [room.id])).rows[0];
assert.equal(after.owner_id, B);
assert.equal((await as(B, `select role from room_members where user_id = $1`, [B])).rows[0].role, "owner");
assert.equal((await as(A, `select * from rooms`)).rows.length, 0);
ok("owner leaving hands ownership to earliest member");
await as(B, `select leave_room($1)`, [room.id]);
assert.equal((await db.query(`select count(*)::int n from rooms`)).rows[0].n, 0);
ok("last member leaving deletes the room");

const r2 = (await as(A, `select * from create_room('Old')`)).rows[0];
await db.query(`update rooms set last_active_at = now() - interval '8 days' where id = $1`, [r2.id]);
await db.exec(`delete from join_attempts`);
assert.equal((await as(B, `select join_room($1) as r`, [r2.code])).rows[0].r.status, "not_found");
assert.equal((await db.query(`select delete_stale_rooms() as n`)).rows[0].n, 1);
ok("inactive rooms expire and get cleaned up");

const codes = (await db.query(`select generate_room_code() c from generate_series(1, 3000)`)).rows.map((r) => r.c);
assert.ok(codes.every((c) => /^[A-HJKMNP-Z2-9]{8}$/.test(c)));
assert.equal(new Set(codes).size, codes.length);
const seen = new Set(codes.join(""));
assert.equal(seen.size, 31);
ok("3000 generated codes: valid, unique, all 31 symbols used");

// ---------------------------------------------------------------------------
// Phase 2: live location
// ---------------------------------------------------------------------------

const trip = (await as(A, `select * from create_room('Trip')`)).rows[0];
await as(B, `select join_room($1)`, [trip.code]);
const topic = `room:${trip.id}`;
const locate = (uid, lat = 15.5, lng = 73.8) =>
  as(uid, `select update_my_location($1, $2, $3, 12, 90, 1.5) as stored`, [trip.id, lat, lng]);
const setSharing = (uid, on) =>
  as(uid, `update room_members set is_sharing = $3 where room_id = $1 and user_id = $2`, [trip.id, uid, on]);
const broadcasts = async (event) =>
  (
    await db.query(`select payload from realtime.messages where topic = $1 and event = $2 order by id`, [
      topic,
      event,
    ])
  ).rows.map((r) => r.payload);
const locationCount = async (uid) =>
  (await db.query(`select count(*)::int n from member_locations where user_id = $1`, [uid])).rows[0].n;

await rejects(locate(A), /not_sharing/, "update_my_location needs sharing turned on");
await rejects(locate(C), /not_sharing/, "non-member can't post a location");

await setSharing(A, true);
assert.equal((await locate(A)).rows[0].stored, true);
const seenByB = (await as(B, `select * from member_locations where room_id = $1`, [trip.id])).rows;
assert.equal(seenByB.length, 1);
assert.equal(seenByB[0].user_id, A);
assert.equal(seenByB[0].lat, 15.5);
assert.equal((await as(C, `select * from member_locations`)).rows.length, 0);
ok("sharing member stores location; roommates read it, outsiders don't");

const sent = await broadcasts("location");
assert.equal(sent.length, 1);
assert.equal(sent[0].user_id, A);
assert.equal(sent[0].lat, 15.5);
assert.equal("room_id" in sent[0], false);
ok("location change is broadcast to room:<id> with server-set user_id");

assert.equal((await locate(A, 16, 74)).rows[0].stored, false);
assert.equal((await db.query(`select lat from member_locations where user_id = $1`, [A])).rows[0].lat, 15.5);
await db.query(`update member_locations set updated_at = now() - interval '5 seconds'`);
assert.equal((await locate(A, 16, 74)).rows[0].stored, true);
assert.equal((await db.query(`select lat from member_locations where user_id = $1`, [A])).rows[0].lat, 16);
ok("updates within 1 s are dropped, later ones stored");

await db.query(`update member_locations set updated_at = now() - interval '5 seconds'`);
await rejects(locate(A, 100, 0), /member_locations_lat_check/, "latitude out of range rejected");
await rejects(
  as(A, `insert into member_locations (room_id, user_id, lat, lng) values ($1, $2, 1, 1)`, [trip.id, A]),
  /permission denied/,
  "no direct location inserts",
);
await rejects(as(A, `update member_locations set lat = 1`), /permission denied/, "no direct location updates");

await db.query(`update rooms set last_active_at = now() - interval '1 hour' where id = $1`, [trip.id]);
await db.query(`update member_locations set updated_at = now() - interval '5 seconds'`);
await locate(A);
const bumped = (
  await db.query(`select last_active_at > now() - interval '1 minute' as fresh from rooms where id = $1`, [trip.id])
).rows[0];
assert.equal(bumped.fresh, true);
ok("sharing keeps the room active");

// Realtime channel authorization
const readTopic = (uid, t) => onTopic(uid, t, `select * from realtime.messages where topic = $1`, [topic]);
assert.ok((await readTopic(B, topic)).rows.length > 0);
assert.equal((await readTopic(C, topic)).rows.length, 0);
assert.equal((await readTopic(B, "room:not-a-uuid")).rows.length, 0);
ok("only members can receive on room:<id>; malformed topics match nothing");

await onTopic(B, topic, `insert into realtime.messages (topic, extension) values ($1, 'presence')`, [topic]);
ok("members can track presence");
await rejects(
  onTopic(B, topic, `insert into realtime.messages (topic, extension, event) values ($1, 'broadcast', 'location')`, [
    topic,
  ]),
  /row-level security/,
  "members can't send broadcasts (no spoofed positions)",
);
await rejects(
  onTopic(C, topic, `insert into realtime.messages (topic, extension) values ($1, 'presence')`, [topic]),
  /row-level security/,
  "outsiders can't join presence",
);

await setSharing(A, false);
assert.equal(await locationCount(A), 0);
assert.deepEqual((await broadcasts("location_removed")).at(-1), { user_id: A });
ok("turning sharing off deletes the position and broadcasts location_removed");

await setSharing(B, true);
await locate(B);
assert.equal(await locationCount(B), 1);
await as(A, `delete from room_members where room_id = $1 and user_id = $2`, [trip.id, B]);
assert.equal(await locationCount(B), 0);
assert.deepEqual((await broadcasts("location_removed")).at(-1), { user_id: B });
assert.equal((await readTopic(B, topic)).rows.length, 0);
ok("removed member's position is deleted and they lose channel access");

await rejects(as(A, `select broadcast_member_location()`), /permission denied/, "trigger functions not callable");

// ---------------------------------------------------------------------------
// Phase 3: pins
// ---------------------------------------------------------------------------

await as(B, `select join_room($1)`, [trip.code]);
const addPin = (uid, title, visibility, extra = {}) =>
  as(
    uid,
    `insert into pins (room_id, lat, lng, title, message, icon, color, visibility)
     values ($1, $2, $3, $4, $5, $6, $7, $8) returning *`,
    [trip.id, extra.lat ?? 15.5, extra.lng ?? 73.8, title, extra.message ?? "", extra.icon ?? "pin", extra.color ?? "#ef4444", visibility],
  );
const visiblePins = async (uid) => (await as(uid, `select title from pins where room_id = $1 order by title`, [trip.id])).rows.map((r) => r.title);

const secret = (await addPin(A, "  Secret spot ", "private", { message: " just for me " })).rows[0];
assert.equal(secret.owner_id, A);
assert.equal(secret.title, "Secret spot");
assert.equal(secret.message, "just for me");
ok("member adds a private pin; owner comes from the session, text is trimmed");
assert.deepEqual(await visiblePins(A), ["Secret spot"]);
assert.deepEqual(await visiblePins(B), []);
assert.equal((await broadcasts("pin_upserted")).length, 0);
ok("private pin: only its creator sees it, nothing broadcast");

const meet = (await addPin(A, "Meet here", "room", { message: "Lunch at 1", icon: "food" })).rows[0];
assert.deepEqual(await visiblePins(B), ["Meet here"]);
assert.deepEqual(await visiblePins(C), []);
const upserted = (await broadcasts("pin_upserted")).at(-1);
assert.equal(upserted.id, meet.id);
assert.equal(upserted.message, "Lunch at 1");
assert.equal("room_id" in upserted, false);
ok("shared pin: roommates see it, outsiders don't, change is broadcast");

await rejects(
  as(B, `insert into pins (room_id, owner_id, lat, lng, title) values ($1, $2, 1, 1, 'x')`, [trip.id, A]),
  /permission denied/,
  "can't create a pin as someone else",
);
await rejects(addPin(C, "Intruder", "room"), /row-level security/, "non-member can't add pins");
await rejects(addPin(B, "   ", "room"), /pins_title_check/, "blank title rejected");
await rejects(addPin(B, "Long", "room", { message: "x".repeat(501) }), /pins_message_check/, "message over 500 chars rejected");
await rejects(addPin(B, "Icon", "room", { icon: "skull" }), /pins_icon_check/, "unknown icon rejected");

await as(B, `update pins set title = 'Hijacked' where id = $1`, [meet.id]);
await as(B, `delete from pins where id = $1`, [meet.id]);
assert.deepEqual(await visiblePins(A), ["Meet here", "Secret spot"]);
ok("members can't edit or delete someone else's pin");
await rejects(as(A, `update pins set owner_id = $2 where id = $1`, [meet.id, B]), /permission denied/, "owner can't be changed");
await rejects(as(A, `update pins set room_id = gen_random_uuid() where id = $1`, [meet.id]), /permission denied/, "room can't be changed");

const before = (await db.query(`select updated_at from pins where id = $1`, [meet.id])).rows[0].updated_at;
await as(A, `update pins set message = 'Lunch at 2' where id = $1`, [meet.id]);
const edited = (await db.query(`select message, updated_at from pins where id = $1`, [meet.id])).rows[0];
assert.equal(edited.message, "Lunch at 2");
assert.ok(edited.updated_at >= before);
assert.equal((await broadcasts("pin_upserted")).at(-1).message, "Lunch at 2");
ok("creator edits a shared pin; edit is broadcast");

await as(A, `update pins set visibility = 'private' where id = $1`, [meet.id]);
assert.deepEqual(await visiblePins(B), []);
assert.deepEqual((await broadcasts("pin_removed")).at(-1), { id: meet.id });
ok("making a pin private hides it and broadcasts pin_removed");
await as(A, `update pins set visibility = 'room' where id = $1`, [meet.id]);
assert.deepEqual(await visiblePins(B), ["Meet here"]);

const bobsShared = (await addPin(B, "Bob's view", "room")).rows[0];
const bobsPrivate = (await addPin(B, "Bob's secret", "private")).rows[0];
await as(A, `delete from pins where id = any($1)`, [[bobsShared.id, bobsPrivate.id]]);
assert.deepEqual(await visiblePins(B), ["Bob's secret", "Meet here"]);
assert.deepEqual((await broadcasts("pin_removed")).at(-1), { id: bobsShared.id });
ok("room owner can remove shared pins, not private ones");

await as(B, `select leave_room($1)`, [trip.id]);
assert.equal((await db.query(`select count(*)::int n from pins where owner_id = $1`, [B])).rows[0].n, 0);
ok("leaving a room deletes your pins there");

await db.query(`update rooms set last_active_at = now() - interval '1 hour' where id = $1`, [trip.id]);
await addPin(A, "Another", "room");
assert.equal(
  (await db.query(`select last_active_at > now() - interval '1 minute' as fresh from rooms where id = $1`, [trip.id])).rows[0].fresh,
  true,
);
ok("adding a pin keeps the room active");

await db.query(`create or replace function public.max_pins_per_member() returns int language sql immutable as $$ select 3 $$`);
await rejects(addPin(A, "Fourth", "room"), /too_many_pins/, "per-member pin limit enforced");

await rejects(as(A, `select broadcast_pin()`), /permission denied/, "pin trigger functions not callable");

// --- Guest cleanup (Phase 1.5) ---
const OLD_OWNER = "00000000-0000-0000-0000-0000000000a1"; // inactive guest who owns a shared room
const OLD_ALONE = "00000000-0000-0000-0000-0000000000a2"; // inactive guest alone in their room
const FRESH = "00000000-0000-0000-0000-0000000000a3"; // guest who signed in recently
const OLD_ACTIVE = "00000000-0000-0000-0000-0000000000a4"; // old sign-in, but session refreshed recently
await db.exec(`
  insert into auth.users (id, is_anonymous, last_sign_in_at) values
    ('${OLD_OWNER}', true, now() - interval '40 days'),
    ('${OLD_ALONE}', true, now() - interval '40 days'),
    ('${FRESH}', true, now() - interval '2 days'),
    ('${OLD_ACTIVE}', true, now() - interval '40 days');
  insert into auth.sessions (user_id, updated_at) values
    ('${OLD_OWNER}', now() - interval '35 days'),
    ('${OLD_ACTIVE}', now() - interval '1 day');
  update auth.users set last_sign_in_at = now() - interval '90 days' where id = '${A}';
`);
for (const [id, name] of [[OLD_OWNER, "Old owner"], [OLD_ALONE, "Old alone"], [FRESH, "Fresh"], [OLD_ACTIVE, "Old active"]]) {
  await as(id, `select set_profile($1)`, [name]);
}
const shared = (await as(OLD_OWNER, `select * from create_room('Shared by guest')`)).rows[0];
await db.exec(`delete from join_attempts`);
assert.equal((await as(B, `select join_room($1) as r`, [shared.code])).rows[0].r.status, "ok");
const lonely = (await as(OLD_ALONE, `select * from create_room('Lonely')`)).rows[0];
const freshRoom = (await as(FRESH, `select * from create_room('Fresh')`)).rows[0];

await rejects(as(A, `select delete_inactive_guests()`), /permission denied/, "delete_inactive_guests not callable by users");
await rejects(as(A, `select _leave_room($1, $2)`, [shared.id, OLD_OWNER]), /permission denied/, "_leave_room not callable by users");

assert.equal((await db.query(`select delete_inactive_guests() as n`)).rows[0].n, 2);
const remaining = (await db.query(`select id from auth.users order by id`)).rows.map((r) => r.id);
assert.ok(!remaining.includes(OLD_OWNER) && !remaining.includes(OLD_ALONE));
assert.ok(remaining.includes(FRESH) && remaining.includes(OLD_ACTIVE) && remaining.includes(A));
ok("only inactive guests are deleted (recent sign-in, recent session and saved accounts kept)");

assert.equal((await db.query(`select owner_id from rooms where id = $1`, [shared.id])).rows[0].owner_id, B);
assert.equal((await as(B, `select role from room_members where room_id = $1 and user_id = $2`, [shared.id, B])).rows[0].role, "owner");
ok("deleted guest's shared room passes to the remaining member");
assert.equal((await db.query(`select count(*)::int n from rooms where id = $1`, [lonely.id])).rows[0].n, 0);
assert.equal((await db.query(`select count(*)::int n from rooms where id = $1`, [freshRoom.id])).rows[0].n, 1);
ok("deleted guest's solo room is removed; active guests' rooms untouched");

// ---------------------------------------------------------------------------
// Phase 6: shared API rate limits
// ---------------------------------------------------------------------------

const hit = (uid, bucket = "directions", windowS = 60) =>
  as(uid, `select consume_rate_limit($1, $2) as n`, [bucket, windowS]).then((r) => r.rows[0].n);

assert.equal(await hit(A), 1);
assert.equal(await hit(A), 2);
assert.equal(await hit(A), 3);
ok("consume_rate_limit counts hits per user and window");
assert.equal(await hit(B), 1);
assert.equal(await hit(A, "stops"), 1);
ok("counters are separate per user and per bucket");

await db.query(`update api_usage set window_start = window_start - interval '1 hour' where user_id = $1`, [A]);
assert.equal(await hit(A), 1);
ok("a new window starts from zero");

await rejects(hit(A, "Bad-Bucket!"), /invalid_rate_limit/, "bucket names are validated");
await rejects(hit(A, "directions", 0), /invalid_rate_limit/, "window length is validated");
await db.exec(`select set_config('request.jwt.claim.sub', '', false)`);
await rejects(
  db.query(`select consume_rate_limit('directions', 60)`),
  /not_authenticated/,
  "rate limit needs a signed-in user",
);
await rejects(as(A, `select * from api_usage`), /permission denied/, "api_usage hidden from clients");
await rejects(
  as(A, `insert into api_usage (user_id, bucket, window_start) values ($1, 'directions', now())`, [A]),
  /permission denied/,
  "clients can't reset or forge counters",
);

// --- Room lock (20261128000000_room_lock.sql) ---
{
  const locked = (await as(A, `select * from create_room('Locked trip')`)).rows[0];
  assert.equal((await as(B, `select join_room($1) as r`, [locked.code])).rows[0].r.status, "ok");
  await rejects(as(B, `select set_room_locked($1, true)`, [locked.id]), /not_room_owner/, "only the owner can lock a room");
  await as(A, `select set_room_locked($1, true)`, [locked.id]);
  assert.equal((await as(B, `select is_locked from rooms where id = $1`, [locked.id])).rows[0].is_locked, true);
  ok("owner locks the room; members can see it's locked");
  assert.equal((await as(C, `select join_room($1) as r`, [locked.code])).rows[0].r.status, "locked");
  assert.equal((await as(C, `select * from rooms where id = $1`, [locked.id])).rows.length, 0);
  ok("newcomers can't join a locked room");
  assert.equal((await as(B, `select join_room($1) as r`, [locked.code])).rows[0].r.status, "ok");
  ok("existing members can still open a locked room");
  await as(A, `select set_room_locked($1, false)`, [locked.id]);
  assert.equal((await as(C, `select join_room($1) as r`, [locked.code])).rows[0].r.status, "ok");
  ok("unlocking lets people join again");
  await rejects(as(B, `update rooms set is_locked = false where id = $1`, [locked.id]), /permission denied/, "clients can't flip the lock directly");
}

// --- Chat (20261128010000_chat.sql) ---
{
  const chat = (await as(A, `select * from create_room('Chat room')`)).rows[0];
  await as(B, `select join_room($1)`, [chat.code]);
  const msg = (await as(B, `insert into messages (room_id, body) values ($1, '  hello  ') returning *`, [chat.id])).rows[0];
  assert.equal(msg.body, "hello");
  assert.equal(msg.user_id, B);
  ok("members post messages as themselves, trimmed");
  const sent = await db.query(`select event, payload from realtime.messages where topic = $1 and event like 'message%' order by id`, [`room:${chat.id}`]);
  assert.equal(sent.rows.at(-1).event, "message");
  assert.equal(sent.rows.at(-1).payload.body, "hello");
  assert.equal(sent.rows.at(-1).payload.room_id, undefined);
  ok("new messages are broadcast to the room channel");
  assert.equal((await as(A, `select * from messages where room_id = $1`, [chat.id])).rows.length, 1);
  assert.equal((await as(C, `select * from messages where room_id = $1`, [chat.id])).rows.length, 0);
  ok("only members read messages");
  await rejects(as(C, `insert into messages (room_id, body) values ($1, 'hi')`, [chat.id]), /row-level security|violates/, "non-members can't post");
  await rejects(as(B, `insert into messages (room_id, user_id, body) values ($1, $2, 'fake')`, [chat.id, A]), /permission denied/, "can't post as someone else");
  await rejects(as(B, `insert into messages (room_id, body) values ($1, '   ')`, [chat.id]), /check constraint|violates/, "empty messages are rejected");
  await rejects(as(B, `update messages set body = 'edited' where id = $1`, [msg.id]), /permission denied/, "messages can't be edited");
  const aDel = await as(C, `delete from messages where id = $1 returning id`, [msg.id]);
  assert.equal(aDel.rows.length, 0);
  ok("non-members can't delete messages");
  const own = (await as(A, `insert into messages (room_id, body) values ($1, 'owner here') returning id`, [chat.id])).rows[0];
  assert.equal((await as(B, `delete from messages where id = $1 returning id`, [own.id])).rows.length, 0);
  ok("members can't delete others' messages");
  assert.equal((await as(A, `delete from messages where id = $1 returning id`, [msg.id])).rows.length, 1);
  ok("the room owner can remove any message");
  const removed = await db.query(`select payload from realtime.messages where topic = $1 and event = 'message_removed' order by id desc limit 1`, [`room:${chat.id}`]);
  assert.equal(removed.rows[0].payload.id, msg.id);
  ok("deleted messages are announced");
  for (let i = 0; i < 20; i++) await as(B, `insert into messages (room_id, body) values ($1, $2)`, [chat.id, `m${i}`]);
  await rejects(as(B, `insert into messages (room_id, body) values ($1, 'one too many')`, [chat.id]), /too_many_messages/, "flood guard: 20 messages a minute");
  await as(B, `select leave_room($1)`, [chat.id]);
  assert.equal((await as(A, `select * from messages where room_id = $1 and user_id = $2`, [chat.id, B])).rows.length, 0);
  ok("leaving a room deletes your messages in it");
}

// --- Pin reactions (20261128020000_pin_reactions.sql) ---
{
  const r = (await as(A, `select * from create_room('Reactions')`)).rows[0];
  await as(B, `select join_room($1)`, [r.code]);
  const shared = (await as(A, `insert into pins (room_id, lat, lng, title, visibility) values ($1, 1, 1, 'Cafe', 'room') returning id`, [r.id])).rows[0];
  const secret = (await as(A, `insert into pins (room_id, lat, lng, title) values ($1, 1, 1, 'Mine') returning id`, [r.id])).rows[0];
  const added = (await as(B, `insert into pin_reactions (pin_id, emoji) values ($1, '👍') returning *`, [shared.id])).rows[0];
  assert.equal(added.room_id, r.id);
  assert.equal(added.user_id, B);
  ok("members react to shared pins; room comes from the pin");
  const sent = await db.query(`select event, payload from realtime.messages where topic = $1 and event like 'reaction%' order by id desc limit 1`, [`room:${r.id}`]);
  assert.equal(sent.rows[0].event, "reaction_added");
  assert.deepEqual(sent.rows[0].payload, { pin_id: shared.id, user_id: B, emoji: "👍" });
  ok("reactions on shared pins are broadcast");
  await rejects(as(B, `insert into pin_reactions (pin_id, emoji) values ($1, '👍')`, [secret.id]), /pin_not_found|row-level security|violates/, "can't react to someone else's private pin");
  await as(A, `insert into pin_reactions (pin_id, emoji) values ($1, '❤️')`, [secret.id]);
  assert.equal((await as(B, `select * from pin_reactions where pin_id = $1`, [secret.id])).rows.length, 0);
  ok("reactions on a private pin stay private");
  await rejects(as(B, `insert into pin_reactions (pin_id, emoji) values ($1, '💩')`, [shared.id]), /check constraint|violates/, "only the offered emoji are allowed");
  await rejects(as(B, `insert into pin_reactions (pin_id, emoji) values ($1, '👍')`, [shared.id]), /duplicate key|unique/, "one of each emoji per person");
  await rejects(as(C, `insert into pin_reactions (pin_id, emoji) values ($1, '🎉')`, [shared.id]), /pin_not_found|row-level security|violates/, "non-members can't react");
  assert.equal((await as(A, `delete from pin_reactions where pin_id = $1 and user_id = $2 returning *`, [shared.id, B])).rows.length, 0);
  ok("you can't remove someone else's reaction");
  assert.equal((await as(B, `delete from pin_reactions where pin_id = $1 and user_id = $2 returning *`, [shared.id, B])).rows.length, 1);
  const gone = await db.query(`select event from realtime.messages where topic = $1 and event like 'reaction%' order by id desc limit 1`, [`room:${r.id}`]);
  assert.equal(gone.rows[0].event, "reaction_removed");
  ok("removing your reaction is broadcast");
  await as(B, `insert into pin_reactions (pin_id, emoji) values ($1, '🎉')`, [shared.id]);
  await as(A, `delete from pins where id = $1`, [shared.id]);
  assert.equal((await db.query(`select count(*)::int as n from pin_reactions where pin_id = $1`, [shared.id])).rows[0].n, 0);
  ok("reactions go away with their pin");
}

// --- Polls (20261128030000_polls.sql) ---
{
  const r = (await as(A, `select * from create_room('Polls')`)).rows[0];
  await as(B, `select join_room($1)`, [r.code]);
  const pin = async (uid, vis = "room") =>
    (await as(uid, `insert into pins (room_id, lat, lng, title, visibility) values ($1, 1, 1, 'P', $2) returning id`, [r.id, vis])).rows[0].id;
  const p1 = await pin(A), p2 = await pin(B), p3 = await pin(A), priv = await pin(A, "private");
  const poll = (await as(B, `insert into polls (room_id, question, pin_ids) values ($1, ' Dinner? ', $2) returning *`, [r.id, [p1, p2]])).rows[0];
  assert.equal(poll.question, "Dinner?");
  assert.equal(poll.owner_id, B);
  ok("members create polls over shared pins");
  await rejects(as(B, `insert into polls (room_id, question, pin_ids) values ($1, 'x', $2)`, [r.id, [p1, priv]]), /poll_bad_options/, "private pins can't be options");
  await rejects(as(B, `insert into polls (room_id, question, pin_ids) values ($1, 'x', $2)`, [r.id, [p1, p1]]), /poll_duplicate_options/, "options must be distinct");
  await rejects(as(B, `insert into polls (room_id, question, pin_ids) values ($1, 'x', $2)`, [r.id, [p1]]), /check constraint|violates/, "at least two options");
  await rejects(as(C, `insert into polls (room_id, question, pin_ids) values ($1, 'x', $2)`, [r.id, [p1, p2]]), /row-level security|violates|poll_bad/, "non-members can't create polls");
  await as(A, `insert into poll_votes (poll_id, pin_id) values ($1, $2)`, [poll.id, p1]);
  await as(B, `insert into poll_votes (poll_id, pin_id) values ($1, $2)`, [poll.id, p1]);
  await as(B, `update poll_votes set pin_id = $2 where poll_id = $1 and user_id = $3`, [poll.id, p2, B]);
  const votes = (await as(A, `select user_id, pin_id, room_id from poll_votes where poll_id = $1 order by user_id`, [poll.id])).rows;
  assert.deepEqual(votes.map((v) => [v.user_id, v.pin_id]), [[A, p1], [B, p2]]);
  assert.equal(votes[0].room_id, r.id);
  ok("one vote each, changeable");
  await rejects(as(A, `insert into poll_votes (poll_id, pin_id) values ($1, $2)`, [poll.id, p2]), /duplicate key|unique/, "can't vote twice");
  await rejects(as(B, `update poll_votes set pin_id = $2 where poll_id = $1 and user_id = $3`, [poll.id, p3, B]), /poll_bad_option/, "votes must be for an option");
  assert.equal((await as(A, `update poll_votes set pin_id = $2 where poll_id = $1 and user_id = $3 returning *`, [poll.id, p1, B])).rows.length, 0);
  ok("you can't change someone else's vote");
  assert.equal((await as(C, `select * from poll_votes where poll_id = $1`, [poll.id])).rows.length, 0);
  ok("non-members can't see votes");
  const changes = await db.query(`select count(*)::int as n from realtime.messages where topic = $1 and event = 'poll_changed'`, [`room:${r.id}`]);
  assert.ok(changes.rows[0].n >= 4);
  ok("poll changes are broadcast");
  await rejects(as(C, `select set_poll_closed($1, true)`, [poll.id]), /not_poll_owner/, "outsiders can't close a poll");
  await as(A, `select set_poll_closed($1, true)`, [poll.id]);
  await rejects(as(A, `update poll_votes set pin_id = $2 where poll_id = $1 and user_id = $3`, [poll.id, p2, A]), /poll_closed/, "no voting once closed (room owner closed it)");
  await rejects(as(B, `update polls set is_closed = false where id = $1`, [poll.id]), /permission denied/, "polls can't be edited directly");
  assert.equal((await as(A, `delete from polls where id = $1 returning id`, [poll.id])).rows.length, 1);
  assert.equal((await db.query(`select count(*)::int as n from poll_votes where poll_id = $1`, [poll.id])).rows[0].n, 0);
  ok("room owner can delete a poll; its votes go with it");
}

// --- SOS, push notifications, arrivals and battery (20261215000000_sos_and_push.sql) ---
{
  const r = (await as(A, `select * from create_room('Trip')`)).rows[0];
  await as(B, `select join_room($1)`, [r.code]);
  const topic = `room:${r.id}`;
  const token = (name) => `ExponentPushToken[${name}]`;
  const register = (uid, name) => as(uid, `select register_push_token($1)`, [token(name)]);
  const cast = async () =>
    (await db.query(`select event, payload from realtime.messages where topic = $1 order by id desc limit 1`, [topic])).rows[0];
  /** Notifications sent while `run` ran. */
  const pushes = async (run) => {
    const before = (await db.query(`select coalesce(max(id), 0) as id from net.sent`)).rows[0].id;
    await run();
    const { rows } = await db.query(`select id, url, body from net.sent where id > $1 order by id`, [before]);
    return rows.map((row) => ({ id: row.id, url: row.url, ...row.body[0] }));
  };

  // Tokens
  await register(A, "phoneA");
  await register(B, "phoneB");
  await register(B, "tabletB");
  await register(C, "phoneC");
  await rejects(as(A, `select * from push_tokens`), /permission denied/, "nobody can read push tokens");
  await rejects(as(A, `select register_push_token('https://evil.example')`), /check constraint|violates/, "only Expo push tokens are accepted");
  await rejects(as(A, `select send_push($1, $2, '{}')`, [r.id, C]), /permission denied/, "clients can't send notifications themselves");

  // Chat
  const [chat, ...more] = await pushes(() => as(A, `insert into messages (room_id, body) values ($1, 'Hi all')`, [r.id]));
  assert.equal(more.length, 0);
  assert.deepEqual(chat.to, [token("phoneB"), token("tabletB")]);
  assert.equal(chat.title, "Trip");
  assert.match(chat.body, /: Hi all$/);
  assert.equal(chat.channelId, "chat");
  assert.deepEqual(chat.data, { type: "chat", roomId: r.id, code: r.code });
  ok("a message notifies everyone else in the room on all their phones, and no one outside it");
  const [long] = await pushes(() => as(B, `insert into messages (room_id, body) values ($1, $2)`, [r.id, "x".repeat(500)]));
  assert.ok(long.body.length < 250);
  ok("long messages are cut short in notifications");

  // Phones that are gone
  await db.query(`insert into net._http_response values ($1, 200, $2)`, [
    chat.id,
    JSON.stringify({ data: [{ status: "ok", id: "x" }, { status: "error", message: "gone", details: { error: "DeviceNotRegistered" } }] }),
  ]);
  await db.query(`insert into net._http_response values ($1, 502, '<html>Bad gateway</html>')`, [long.id]);
  await db.exec(`update push_tokens set updated_at = now() - interval '1 hour'`);
  const [next] = await pushes(() => as(A, `insert into messages (room_id, body) values ($1, 'Again')`, [r.id]));
  // The same statement that learns a phone is gone already leaves it out.
  assert.deepEqual(next.to, [token("phoneB")]);
  assert.equal((await db.query(`select count(*)::int as n from push_tokens where token = $1`, [token("tabletB")])).rows[0].n, 0);
  ok("phones the push service says are gone are forgotten; a broken answer is ignored");

  // SOS
  await rejects(as(C, `select send_sos($1, 1, 1)`, [r.id]), /not_room_member/, "outsiders can't send an SOS to a room");
  const [sos] = await pushes(() => as(A, `select send_sos($1, 12.5, 77.5, 8)`, [r.id]));
  assert.deepEqual(sos.to, [token("phoneB")]);
  assert.equal(sos.channelId, "sos");
  assert.equal(sos.priority, "high");
  assert.match(sos.body, /sent an SOS/);
  assert.ok(!JSON.stringify(sos).includes("77.5"));
  ok("an SOS notifies the others, without putting the position in the notification");
  const raised = await cast();
  assert.equal(raised.event, "sos_changed");
  assert.deepEqual(Object.keys(raised.payload).sort(), ["accuracy_m", "lat", "lng", "started_at", "updated_at", "user_id"]);
  assert.equal(raised.payload.user_id, A);
  const columns = "user_id, lat, lng, accuracy_m, started_at, updated_at";
  const active = (uid) => as(uid, `select ${columns} from sos_alerts where room_id = $1`, [r.id]).then((q) => q.rows);
  assert.equal((await active(B))[0].lat, 12.5);
  assert.equal((await active(C)).length, 0);
  ok("the room sees an active SOS, outsiders don't");
  assert.equal((await pushes(() => as(A, `select send_sos($1, 12.6, 77.5)`, [r.id]))).length, 0);
  assert.equal((await as(A, `select move_sos($1, 12.7, 77.5)`, [r.id])).rows[0].move_sos, true);
  const moved = (await active(B))[0];
  assert.equal(moved.lat, 12.7);
  assert.equal(moved.started_at.getTime(), (await db.query(`select started_at from sos_alerts where room_id = $1`, [r.id])).rows[0].started_at.getTime());
  ok("moving an SOS updates the position without notifying again");
  assert.equal((await as(B, `select move_sos($1, 0, 0)`, [r.id])).rows[0].move_sos, false);
  await as(B, `select end_sos($1)`, [r.id]);
  assert.equal((await active(B))[0].lat, 12.7);
  ok("no one else can move or end your SOS");
  await rejects(as(A, `update sos_alerts set lat = 0`), /permission denied/, "an SOS can't be written directly");
  await rejects(as(A, `select pushed_at from sos_alerts`), /permission denied/, "bookkeeping columns can't be read");
  const [safe] = await pushes(() => as(A, `select end_sos($1)`, [r.id]));
  assert.match(safe.body, /is safe/);
  assert.equal(safe.tag, sos.tag);
  assert.notEqual(safe.channelId, "sos");
  assert.deepEqual(await cast(), { event: "sos_removed", payload: { user_id: A } });
  assert.equal((await active(B)).length, 0);
  assert.equal((await db.query(`select lat from sos_alerts where room_id = $1`, [r.id])).rows[0].lat, null);
  ok("saying you're safe ends it, replaces the notification and erases the position");
  assert.equal((await as(A, `select move_sos($1, 1, 1)`, [r.id])).rows[0].move_sos, false);
  ok("a late position can't bring an ended SOS back");
  assert.equal((await pushes(() => as(A, `select send_sos($1, 1, 1)`, [r.id]))).length, 0);
  assert.equal((await pushes(() => as(A, `select end_sos($1)`, [r.id]))).length, 0);
  ok("raising it again right away shows in the room without ringing every phone");
  await db.query(`update sos_alerts set pushed_at = now() - interval '2 minutes' where room_id = $1`, [r.id]);
  assert.equal((await pushes(() => as(A, `select send_sos($1, 1, 1)`, [r.id]))).length, 1);
  ok("a new SOS later notifies again");
  await db.query(`update sos_alerts set updated_at = now() - interval '25 hours' where room_id = $1`, [r.id]);
  assert.equal((await active(B)).length, 0);
  ok("an SOS without news fades after a day");
  await as(A, `select send_sos($1, 1, 1)`, [r.id]);

  // Arrivals. 0.001 degrees of latitude is about 111 m.
  await as(B, `update room_members set is_sharing = true where room_id = $1 and user_id = $2`, [r.id, B]);
  await as(A, `insert into pins (room_id, lat, lng, title, visibility) values ($1, 10, 20, 'Café', 'room')`, [r.id]);
  await as(A, `insert into pins (room_id, lat, lng, title) values ($1, 10, 20, 'Secret')`, [r.id]);
  const go = (lat, accuracy = 10) =>
    pushes(async () => {
      await db.exec(`update member_locations set updated_at = now() - interval '1 minute'`);
      assert.equal((await as(B, `select update_my_location($1, $2, 20, $3)`, [r.id, lat, accuracy])).rows[0].update_my_location, true);
    });
  assert.equal((await go(10)).length, 0);
  ok("being at a pin when you start sharing isn't an arrival");
  assert.equal((await go(10.001)).length, 0);
  assert.equal((await go(10)).length, 0);
  ok("wandering up to 150 m away isn't leaving");
  assert.equal((await go(10.01)).length, 0);
  assert.equal((await go(10, 500)).length, 0);
  ok("a vague position isn't an arrival");
  const arrived = await go(10.0001);
  assert.equal(arrived.length, 1);
  assert.deepEqual(arrived[0].to, [token("phoneA")]);
  assert.match(arrived[0].body, / arrived at Café$/);
  assert.equal(arrived[0].channelId, "arrivals");
  ok("arriving at a shared pin notifies the others; private pins never do");
  await go(10.01);
  assert.equal((await go(10)).length, 0);
  ok("coming back within ten minutes isn't announced again");
  await go(10.01);
  await db.exec(`update pin_visits set pushed_at = now() - interval '1 hour'`);
  await as(A, `update pins set lat = 10.01 where room_id = $1 and title = 'Café'`, [r.id]);
  assert.equal((await go(10.0101)).length, 0);
  ok("moving a pin onto someone isn't an arrival");

  // Battery
  assert.equal((await as(B, `select update_my_battery($1, 15, false)`, [r.id])).rows[0].update_my_battery, true);
  const charged = await cast();
  assert.equal(charged.event, "location");
  assert.equal(charged.payload.battery_pct, 15);
  assert.equal(charged.payload.is_charging, false);
  await go(10.02);
  assert.equal((await cast()).payload.battery_pct, 15);
  ok("the battery level is relayed with the position and kept when it changes");
  assert.equal((await as(A, `select update_my_battery($1, 15, false)`, [r.id])).rows[0].update_my_battery, false);
  ok("no battery level without a shared position");
  await as(B, `update room_members set is_sharing = false where room_id = $1 and user_id = $2`, [r.id, B]);
  assert.equal((await db.query(`select count(*)::int as n from pin_visits where user_id = $1`, [B])).rows[0].n, 0);
  ok("stopping sharing forgets where you were");

  // Phones changing hands, and leaving
  await register(C, "phoneB");
  assert.equal((await pushes(() => as(A, `insert into messages (room_id, body) values ($1, 'Hi')`, [r.id]))).length, 0);
  ok("a phone that signs in as someone else stops getting the old account's notifications");
  await as(A, `select unregister_push_token($1)`, [token("phoneC")]);
  assert.equal((await db.query(`select count(*)::int as n from push_tokens where user_id = $1`, [C])).rows[0].n, 2);
  ok("you can't unregister someone else's phone");
  await as(C, `select unregister_push_token($1)`, [token("phoneC")]);
  for (let i = 0; i < 12; i++) await register(C, `old${i}`);
  assert.equal((await db.query(`select count(*)::int as n from push_tokens where user_id = $1`, [C])).rows[0].n, 10);
  ok("only a person's newest ten phones are kept");
  await as(A, `select leave_room($1)`, [r.id]);
  const left = await db.query(`select payload from realtime.messages where topic = $1 and event = 'sos_removed' order by id desc limit 1`, [topic]);
  assert.deepEqual(left.rows[0].payload, { user_id: A });
  assert.equal((await active(B)).length, 0);
  ok("leaving the room ends your SOS");

  // Nothing depends on pg_net
  await register(A, "phoneA");
  await as(A, `select join_room($1)`, [r.code]);
  await db.exec(`alter function net.http_post rename to broken`);
  assert.equal((await as(B, `insert into messages (room_id, body) values ($1, 'Still here') returning id`, [r.id])).rows.length, 1);
  await as(B, `select send_sos($1, 1, 1)`, [r.id]);
  assert.equal((await active(A)).length, 1);
  await db.exec(`drop schema net cascade`);
  assert.equal((await as(B, `insert into messages (room_id, body) values ($1, 'And here') returning id`, [r.id])).rows.length, 1);
  ok("messages and SOS still work when notifications can't be sent");
}

console.log("\nALL SQL TESTS PASSED");
