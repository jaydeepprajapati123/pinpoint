# Pinpoint — Implementation Plan

A web app where people join a **room** with an 8-character code, share their **live location** with everyone in it, drop **pins with messages**, get **directions** to a pin, and get **suggested stops** (food, hotel, fuel, …) along the route.

---

## 1. Tech stack

| Concern | Choice | Why |
|---|---|---|
| Framework | **Next.js 16 (App Router, Cache Components) + React 19 + TypeScript** | Server route handlers keep API keys off the client; one deployable. |
| Styling | **Tailwind CSS v4** + **shadcn/ui** (Base UI) | Fast, accessible primitives (dialogs, sheets, toggles). |
| Backend / DB | **Supabase** (Postgres + PostGIS, Auth, Realtime) | Realtime channels + presence out of the box, Row Level Security for room privacy, no custom WebSocket server (Vercel can't host one). |
| Auth | Supabase **anonymous sign-in** (join with just a name) + optional **"Save your account"** upgrade to email & password (Google later) that keeps the same user ID | Zero-friction joining from a shared code, without losing rooms when cookies are cleared or devices change (§2.6). |
| Map rendering | **MapLibre GL JS** via `@vis.gl/react-maplibre` (the MapLibre build of react-map-gl) + OpenFreeMap tiles (style URL configurable) | Free, vector tiles, no API key. |
| Directions | Behind a `RoutingProvider` interface. Default: **OpenRouteService** (free key). Alt: Google Routes API / Mapbox Directions. | Swappable without touching UI. |
| Places (stops) | Behind a `PlacesProvider` interface. Default: **Google Places API (New) — Search Along Route**. Free alt: **Overpass (OSM)** / Geoapify. | Google's along-route search is the best fit for "best stop"; OSM keeps it free. |
| Client state | React state in hooks for now (`useRoom`, `useRoomChannel`); add **Zustand** / **TanStack Query** if rooms get large or data needs caching across pages | Rooms are small; re-rendering the room on each position update is cheap. |
| Forms / validation | react-hook-form + **zod** (shared schemas client/server) | |
| Hosting | **Vercel** (app) + **Supabase Cloud** | |
| Testing | Vitest (logic), Playwright (multi-browser room flows with mocked geolocation) | |

> Geolocation needs **HTTPS** (localhost is fine for dev).

---

## 2. Core features → design

### 2.1 Rooms
- **Create room**: name + optional settings → server generates code.
- **Code**: 8 chars from `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (alphanumeric, ambiguous `0/O/1/I/L` removed) using `crypto.getRandomValues`; ~8.5 × 10¹¹ combinations. Unique DB constraint, retry on collision. Case-insensitive input.
- **Join room**: enter code or open `/r/ABCD2345` link → becomes a `room_member`.
- Join endpoint is **rate-limited** (prevents code brute-forcing).
- Owner can rename, regenerate code, remove members, close room.

### 2.2 Live location sharing (with on/off toggle)
- `navigator.geolocation.watchPosition` (high accuracy).
- **Throttle**: send only if moved > 10 m or 5 s elapsed.
- **Throttle (as built)**: at most every 3 s, when moved ≥ 10 m or accuracy improved ≥ 20 m, plus a 15 s heartbeat while still. The DB drops updates < 1 s apart.
- **Write path**: every sent fix goes through the `update_my_location()` RPC, which upserts `member_locations` (one row per sharing member, last-known only). Only members with `is_sharing` can write.
- **Transport**: a trigger on `member_locations` calls `realtime.send()` to the **private channel** `room:{roomId}` (Broadcast from Database). The sender's `user_id` comes from the DB, and clients have no broadcast-send permission, so positions can't be spoofed. RLS on `realtime.messages` limits the channel to members. *(Changed from the original plan of client-sent broadcasts + a separate 30 s upsert: one path is simpler and spoof-proof, and every write doubles as the late-joiner snapshot.)*
- **Presence**: Realtime presence on the same channel shows who has the room open (online dots).
- **Toggle OFF** → `is_sharing = false`; a trigger deletes the row, which broadcasts `location_removed`. Leaving/removal cascades the same way. Toggle is per room; it stays on across reloads.
- UI: colored avatar marker with heading arrow (when moving), accuracy circle, popup with "updated 12 s ago" / accuracy / speed; live < 45 s, faded after 5 min. Member list shows status and focuses the map on click.
- **Known web limitation**: browsers pause geolocation when the tab is backgrounded or the phone is locked. Show a banner; a native wrapper (Capacitor) is the later fix (see §6).

### 2.3 Pins with messages
- Long-press / right-click on map, or the **Add pin** button then a tap → "Add pin" dialog: title, message, icon (11), color (8), **visibility: Only me | Everyone in the room** (default: only me).
- Private pins are stored server-side but readable only by the creator (RLS).
- **As built:** clients write `pins` directly; RLS + column grants enforce the rules (owner comes from the session; room/owner can't change). A trigger broadcasts shared pins on the room channel (`pin_upserted` / `pin_removed`), like positions. *(Changed from Postgres changes: those can't tell other members when a shared pin turns private.)* Private pins are never broadcast.
- Creator can edit, delete, or switch visibility later. The room owner can remove shared pins (moderation).
- Pins belong to a membership: leaving or being removed from the room deletes that member's pins there. Limit: 200 pins per member per room.
- Later: drag to move a pin.

### 2.4 Directions to a pin
- Select a pin → "Directions" → route from **your current location** to the pin (car / walk / bike).
- Shared pin → every member can request directions from their own position. Private pin → only the creator sees the option.
- Draw route polyline, show distance + ETA + turn list in a bottom sheet.
- Calls go through `/api/route` (keys stay server-side, results cached briefly).
- **As built:** `POST /api/directions` (signed-in users only, zod-validated, 20 requests/min per user, 10-min cache, 1,500 km limit). Provider from env: `ORS_API_KEY` → OpenRouteService; else `OSRM_URL` or the free FOSSGIS OSRM servers (no key; fair use, dev only). OSRM maneuvers are turned into readable instructions. Directions start from your live position if you're sharing, otherwise from a one-off location request (nothing is sent to the room). Car / Walk / Bike, distance, duration, arrival time, step list, refresh. The panel closes if the pin is deleted or made private.
- Later: re-route automatically as you move; live ETA sharing (§6).

### 2.5 Suggested stops along the route
- "Find a stop" button on an active route → category chips: **Food, Coffee, Hotel, Fuel, EV charging, Restaurant, Restroom, ATM, Pharmacy**.
- Optional "stop around …" slider: *halfway / in ~1 h / in ~2 h*.
- **Algorithm** (`/api/stops`):
  1. Take the route polyline; pick the target point (halfway or at time *t*).
  2. Query the places provider within a corridor (~1–2 km buffer) around the route near that point.
  3. For top candidates, compute **detour time** = time(A→stop→B) − time(A→B) with one matrix call.
  4. **Score** = rating × log(review count) − detour penalty − distance-from-target penalty (+ open-now bonus).
  5. Return top 5 with detour minutes, rating, open-now.
- "Add stop" → recompute route with a waypoint; if the destination pin is shared, the stop is shared with the room too.
- **As built:**
  - Categories: Food, Coffee, Fuel, EV charging, Hotel, Restroom, ATM, Pharmacy (Restaurant merged into Food). "Around": Halfway, plus In 30 min / 1 h / 2 h / 3 h when they fall inside the trip.
  - Places: `PlacesProvider` interface over OpenStreetMap data. Nominatim (fast, bounded box search, filtered to the right place type and to within 1 km / 500 m / 300 m of the route for car / bike / walk) first; Overpass (corridor search) when Nominatim finds fewer than 3. The public servers are fair-use and Overpass is often overloaded, so production needs a self-hosted instance or a paid API (Google Places / Geoapify) behind the same interface.
  - Detours: one OSRM table (or ORS matrix) call for the 20 candidates nearest the target, on the leg the target falls on.
  - Score (OSM has no ratings): detour + up to 5 min for distance from the target − 1 min if opening hours are known. Top 5.
  - Add stop: saves the place as a pin (shared if the destination pin is shared, else private) and re-routes through it (up to 3 stops). Removing a stop from the route keeps the pin. *(No `route_stops` table: pins already carry visibility, realtime and RLS.)*
  - `POST /api/stops`: signed-in users only, 6 searches/min per user, 15-min cache, shares the route cache with `/api/directions`.

### 2.6 Accounts: guest → saved account
**Why:** a guest (anonymous) session survives refreshes and browser restarts (400-day auth cookie), but it is lost for good if the user clears site data, closes a private window, switches device/browser, or Safari drops the cookie after ~7 days without a visit. The guest then becomes a new user and loses room ownership and private pins.

**Approach:** keep guest-first joining, and let anyone attach an email + password to their *existing* user. The user ID doesn't change, so rooms, ownership, memberships and pins carry over with no data migration.

**Upgrade flow ("Save your account")**
1. Guest opens *Save your account* (email + password).
2. `supabase.auth.updateUser({ email })` → Supabase emails a confirmation link. (Supabase only allows setting the password after the email is verified.)
3. The link lands on `/auth/confirm` (route handler, `verifyOtp` with `token_hash`), which confirms the email and returns the user to the app.
4. App prompts for the password → `updateUser({ password })`. The account is now permanent (`is_anonymous = false`).
5. Errors handled: email already registered → "That email already has an account. Sign in instead."; unconfirmed email → "Check your inbox" with a resend button.

**Signing in on another device**
- `/sign-in`: email + password (`signInWithPassword`), plus *Forgot password* (`resetPasswordForEmail` → `/auth/reset`).
- If the current browser is a guest that has joined rooms, warn first: "Signing in switches to your saved account. Rooms you joined as a guest here won't move over." (Merging a guest into an existing account is a later extra.)

**Nudges, not walls**
- "Guest" badge next to the user's name, linking to *Save your account*.
- After creating a room: toast "Save your account so you don't lose this room."
- Banner in rooms a guest owns: "You're the owner as a guest. Save your account to keep it."
- Sign-out appears only for saved accounts. Guests get "Forget this device" with a clear warning that it's permanent.

**Backend / settings**
- No new tables: `auth.users.is_anonymous` and the JWT `is_anonymous` claim tell guests apart. RLS can later use `(auth.jwt()->>'is_anonymous')::boolean` to give saved accounts higher limits.
- Supabase: enable the Email provider with **Confirm email** on, set Site URL + redirect URLs (`/auth/confirm`, `/auth/reset`), use **custom SMTP** in production (the built-in sender is heavily rate-limited), keep CAPTCHA on for sign-ups.
- Guest cleanup job: remove guests inactive for 30+ days, but run `leave_room` for each membership first so owned rooms pass to another member instead of being cascade-deleted.
- Later: "Continue with Google" via `linkIdentity` (needs manual identity linking enabled).

---

## 3. Data model (Postgres / Supabase)

```sql
profiles         (id uuid pk -> auth.users, display_name, avatar_color, created_at)

rooms            (id uuid pk, code char(8) unique, name, owner_id, is_locked bool,
                  expires_at timestamptz null, created_at)

room_members     (room_id, user_id, role text check (role in ('owner','member')),
                  is_sharing bool default false, joined_at, pk(room_id, user_id))

member_locations (room_id, user_id, lat, lng, accuracy_m, heading, speed_mps, updated_at,
                  pk(room_id, user_id), fk -> room_members on delete cascade)
                  -- plain lat/lng for now; switch to PostGIS when Phase 5 needs spatial queries

pins             (id uuid pk, room_id, owner_id default auth.uid(), lat, lng, title (1–60),
                  message (≤500), icon, color, visibility text check (visibility in ('private','room')),
                  created_at, updated_at, fk (room_id, owner_id) -> room_members on delete cascade)

-- route_stops (planned) was dropped: stops are saved as pins (see §2.5).
```

**RLS rules (summary)**
- `rooms`, `room_members`, `member_locations`: readable only if you are a member of that room.
- `pins`: readable if `visibility = 'room'` and you are a member, **or** you are the owner.
- Writes only by the row owner (owner/admin for room settings).
- Realtime channel authorization via RLS on `realtime.messages` (membership check).
- Join-by-code goes through a `security definer` RPC `join_room(code)` so codes can't be enumerated with a plain select.

---

## 4. Project structure

```
src/
  app/
    page.tsx                      # landing: create / join
    r/[code]/page.tsx             # room map view
    sign-in/page.tsx              # email + password sign-in, forgot password
    account/page.tsx              # guest → saved account, change password, sign out
    forgot-password/page.tsx      # request a reset link
    auth/confirm/route.ts         # email link handler (verifyOtp or PKCE code exchange)
    auth/reset/page.tsx           # set a new password
    api/
      route/route.ts              # directions proxy
      stops/route.ts              # stop suggestions
      rooms/route.ts              # create room (code generation)
  components/
    auth/ AuthProvider, NameForm
    account/ AccountPanel, EmailForm, PasswordForm, SignInPanel, GuestBadge, GuestOwnerBanner
    map/  MapView, MemberMarker, PinMarker, RouteLayer, StopMarkers
    room/ RoomHeader, MemberList, ShareToggle, InviteDialog
    pins/ PinSheet, PinForm
    route/ DirectionsSheet, StopFinder, CategoryChips
    ui/   (shadcn components)
  lib/
    supabase/ client.ts, server.ts, middleware.ts
    geo/  throttle.ts, polyline.ts, distance.ts
    providers/ routing/ (ors.ts, google.ts, index.ts)
               places/  (google.ts, overpass.ts, index.ts)
    room-code.ts
    schemas.ts                    # zod
  hooks/ useLiveLocation, useRoomChannel, usePins, useRoute
  stores/ roomStore.ts, mapStore.ts
supabase/
  migrations/                     # SQL + RLS policies
tests/ (vitest + playwright)
```

---

## 5. Build phases

| # | Phase | Deliverable |
|---|---|---|
| 0 ✅ | **Setup** | Next.js + TS + Tailwind + shadcn, ESLint/Prettier, Supabase project, env vars, CI lint/typecheck. |
| 1 ✅ | **Auth & rooms** | Anonymous sign-in with display name; create room (code), join by code/link, member list, leave room. Migrations + RLS. |
| 1.5 ✅ | **Save account** | "Save your account" upgrade on `/account` (email + password on the same user ID), `/auth/confirm`, `/sign-in`, forgot/reset password, Guest badge + owner nudges, sign-out for saved accounts. See §2.6. |
| 2 ✅ | **Map & live location** | Map view, geolocation hook with throttling, Realtime broadcast + presence, share on/off toggle, last-known persistence, stale indicators. |
| 3 ✅ | **Pins** | Add/edit/delete pins with messages, private vs shared, realtime sync. |
| 4 ✅ | **Directions** | Routing provider + `/api/route`, route layer, ETA/turns sheet, shared vs private access. |
| 5 ✅ | **Stop suggestions** | Places provider + `/api/stops`, scoring, category filters, add-stop re-routing. |
| 6 ✅ | **Polish & ship** | Mobile-first layout, PWA manifest, error/empty states, rate limiting, Playwright multi-user tests, deploy to Vercel. *As built:* phone panel handle, safe areas, collapsed attribution; manifest + generated icons; error/global-error/404 pages; Postgres-backed API rate limits; security headers; Playwright two-user test using installed Chrome. Deploy is a README checklist (needs your Vercel/GitHub accounts). Still to do before a public launch: CAPTCHA on sign-up, own place-search servers or a paid API, ORS key, real-SMTP email test, optional CSP. |

Phases 1–3 make a usable MVP; 4–5 are the navigation layer.

---

## 6. Extra features worth adding

**Safety & awareness**
- ✅ **Live ETA sharing** — "Aarav is 12 min away" for everyone heading to a shared pin. *As built:* sent in Realtime presence while navigating to a shared pin with location sharing on; shown in the member list and the pin popup.
- ✅ **Arrival / geofence alerts** — notify the room when someone reaches or leaves a pin. *As built:* in-app toasts worked out on each viewer's device (arrive within 60 m, leave beyond 150 m); push notifications still to do.
- **SOS button** — sends a high-priority alert with exact location to the room.
- **Battery level & last-seen** next to each member.
- **Timed sharing** — "share for 1 h / until I arrive", auto-off.
- **Approximate mode** — share a fuzzed ~500 m location instead of exact.

**Group coordination**
- **Fair meeting point** — suggest a place (café, park) that minimizes the *longest* travel time across all members.
- **Pin polls** — drop 3 restaurant pins, members vote.
- **Room chat** + reactions on pins.
- **Follow-the-leader / convoy mode** — everyone uses the leader's route; alert if someone falls behind or goes off-route.

**Trips**
- **Itinerary mode** — ordered list of pins/stops as a multi-day trip.
- **Breadcrumb trail** (opt-in) — replay of the path taken.
- **Weather along the route** and **fuel/EV range planning**.
- **Natural-language stop search** — "veg restaurant with parking, roughly halfway" parsed by an LLM into filters.

**Room management & reach**
- QR code + share link invites, room expiry, lock room, kick members.
- **PWA + push notifications**; later a **Capacitor** wrapper for true background location (the biggest web limitation).
- Dark mode, offline map caching for saved areas.

---

## 7. Decisions to confirm before building

1. **Places/routing provider**: Google (best stop quality, needs a billing account) vs. free OSM stack (OpenRouteService + Overpass). *Default: provider interfaces, start with Google Places + ORS routing.*
2. ~~**Accounts**~~ — *Decided:* guest-first, with an optional "Save your account" upgrade to email + password (§2.6). Google sign-in later.
3. **Room lifetime**: permanent or auto-expire (e.g. 7 days of inactivity)? *Default: expire after 7 days inactive.*
4. **Location history**: store only last-known position (privacy-friendly) or keep a trail? *Default: last-known only.*
