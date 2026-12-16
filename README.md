# Pinpoint

Share live location with a group in a room, pin places with messages, get directions, and find stops along the way. See [PLAN.md](PLAN.md) for the full plan.

**Status:** Phases 0–6 and 1.5 done (Phase 6: deploy is a checklist below; you run it).
- Anonymous sign-in with a display name; create a room (8-character code), join by code or link, invite, leave, owner controls (new code, remove member, close room).
- Live map (MapLibre + OpenFreeMap): share your location on/off per room, see everyone's position update live with accuracy circles and heading, online dots, and "last seen" for stale positions.
- Guest-first accounts with an optional **Save your account** upgrade (email + password on the same user, so rooms and pins carry over), sign-in on other devices, forgot/reset password, and reminders for guests who own rooms.
- Pins with messages: right-click / long-press the map (or **Add pin**), pick an icon and color, keep it private or share it with the room. Shared pins appear for everyone live.
- Directions to any pin you can see: car, walk or bike, drawn on the map with distance, ETA and turn-by-turn steps.
- Stop suggestions along a route (food, coffee, fuel, EV charging, hotel, restroom, ATM, pharmacy), ranked by real detour time; add one and the route goes through it.
- Meetups: suggest fair places to meet, vote on them in a popup, then see everyone's way there, with shared trips for people who start near each other.
- Works as an installable app (PWA manifest + icons), phone-friendly room layout, error and 404 pages, shared rate limits, security headers, and Playwright tests with two real users.

## Setup

1. **Create a Supabase project** at [supabase.com](https://supabase.com).
2. **Turn on anonymous sign-ins:** Authentication → Sign In / Providers → *Allow anonymous sign-ins*.
   Anonymous sign-up is open to anyone with the URL. **Don't turn on Supabase CAPTCHA yet**: the app doesn't send a CAPTCHA token, so every sign-in would fail. Adding one (e.g. Cloudflare Turnstile) is on the launch checklist below.
3. **Create the schema:** in the SQL Editor, run each file in [`supabase/migrations/`](supabase/migrations/) in name order:
   1. [`20261125000000_rooms.sql`](supabase/migrations/20261125000000_rooms.sql): profiles, rooms, membership.
   2. [`20261125010000_live_location.sql`](supabase/migrations/20261125010000_live_location.sql): live location and Realtime authorization.
   3. [`20261125020000_pins.sql`](supabase/migrations/20261125020000_pins.sql): pins.
   4. [`20261125030000_guest_cleanup.sql`](supabase/migrations/20261125030000_guest_cleanup.sql): cleanup job for inactive guests (see below).
   5. [`20261125040000_api_rate_limits.sql`](supabase/migrations/20261125040000_api_rate_limits.sql): shared rate limits for directions and stop search. Without it the app still works, but limits are counted per server instance.
   6. [`20261128000000_room_lock.sql`](supabase/migrations/20261128000000_room_lock.sql): lets the owner lock a room so no one new can join.
   7. [`20261128010000_chat.sql`](supabase/migrations/20261128010000_chat.sql): room chat.
   8. [`20261128020000_pin_reactions.sql`](supabase/migrations/20261128020000_pin_reactions.sql): emoji reactions on pins.
   9. [`20261128030000_polls.sql`](supabase/migrations/20261128030000_polls.sql): polls where the room votes on shared pins.
   10. [`20261215000000_sos_and_push.sql`](supabase/migrations/20261215000000_sos_and_push.sql): stored SOS alerts, battery levels and the phone app's notifications. It turns on the `pg_net` extension. Without it an SOS only reaches people who have the room open.

   Only run the ones you haven't run yet.
4. **Set up email accounts** (for *Save your account*):
   - Authentication → Sign In / Providers → **Email**: enabled, with **Confirm email** on.
   - Authentication → URL Configuration: set **Site URL** to your app's URL, and add these **Redirect URLs**:
     `http://localhost:3000/**` and your production URL followed by `/**`.
   - Production: set up **custom SMTP** (Authentication → Emails → SMTP Settings). Supabase's built-in sender only sends a few emails per hour and is meant for testing.
   - Recommended, so email links also work when opened on a different device (e.g. on your phone): in Authentication → Emails → Templates, change the link in **Change Email Address** and **Reset Password** to:

     ```
     Change Email Address:  {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email_change&next=/account?confirmed=1
     Reset Password:        {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/auth/reset
     ```

     With the default templates, links only work in the browser where the email was requested.
5. **Add your keys:** copy `.env.example` to `.env.local` and fill in the project URL and **publishable** key (Project Settings → API Keys).
6. **Run it:**

   ```bash
   npm install
   npm run dev
   ```

   Open http://localhost:3000. To try it with two people, open a second browser profile or a private window (each gets its own anonymous user).

   Browsers only allow location on `https://` pages and `localhost`. To test on a phone, use an HTTPS tunnel or deploy a preview; `http://192.168.x.x:3000` won't get a location. In Chrome DevTools you can fake positions under **More tools → Sensors**.

### Optional: directions provider

Directions work out of the box using the free [FOSSGIS OSRM](https://routing.openstreetmap.de) servers, which are for light/fair use. For real traffic, set one of these server-only variables in `.env.local`:

- `ORS_API_KEY`: an [OpenRouteService](https://openrouteservice.org/dev/#/signup) key (free plan: 2,000 directions/day).
- `OSRM_URL`: your own OSRM server.

### Optional: place search servers

Stop suggestions use OpenStreetMap data from the public [Nominatim](https://nominatim.org) and [Overpass](https://wiki.openstreetmap.org/wiki/Overpass_API) servers. They're free but fair-use only, and Overpass is often overloaded, so searches can be slow or fail at busy times. For real traffic, run your own (or put a paid places API behind `PlacesProvider` in `src/lib/places/`) and set:

- `NOMINATIM_URL`: your Nominatim server.
- `OVERPASS_URL`: your Overpass server(s), comma-separated.

### Optional: another map style

The map uses [OpenFreeMap](https://openfreemap.org) tiles (free, no key). To use another MapLibre style, set `NEXT_PUBLIC_MAP_STYLE_URL` in `.env.local`.

### Optional: Continue with Google

The sign-in page and the guest "Save your account" card can offer Google. It stays hidden until you set it up:

1. In Google Cloud, create an OAuth client (type *Web application*) with the redirect URI Supabase shows you.
2. In Supabase → Authentication → Sign In / Providers, enable **Google** with that client's ID and secret.
3. To let guests keep their rooms when they save with Google, also enable **Manual linking** there.
4. Make sure your site's `/auth/confirm` URL is allowed under Authentication → URL Configuration (it already is if email links work).
5. Set `NEXT_PUBLIC_GOOGLE_AUTH=1` (locally in `.env.local`, and in Vercel's environment variables) and redeploy.

### Optional: clean up inactive guests

Guests who haven't been active for 30 days can be deleted. Rooms they own pass to another member first (or are deleted if they were alone). Saved accounts are never touched. With `pg_cron` enabled:

```sql
select cron.schedule('cleanup-guests', '30 3 * * *', 'select public.delete_inactive_guests()');
```

### Optional: clean up expired rooms

Rooms with no activity for 7 days stop accepting joins. To delete them, enable the `pg_cron` extension and run:

```sql
select cron.schedule('cleanup-rooms', '0 3 * * *', 'select public.delete_stale_rooms()');
```

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm run build` | Production build (also type-checks) |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript only |
| `npm test` | Unit tests (Vitest) |
| `npm run test:db` | Runs the migrations in in-memory Postgres (PGlite) and checks the RPCs, RLS and Realtime policies as different users |
| `npm run test:e2e` | Playwright: two real browser users join a room, share location, add shared/private pins, close it. Needs your Supabase env; creates anonymous users and a room per run. Uses installed Chrome; set `PLAYWRIGHT_BASE_URL` to test a server that's already running |
| `node --env-file=.env.local scripts/simulate-member.mjs <CODE>` | Joins a room as a fake member who walks around and shares a location, and logs what it receives. Useful for testing the live map without a second device. Options: `--name`, `--seconds`, `--lat`/`--lng`, `--pin "Title"` (drops a shared pin), `--leave`. Creates an anonymous user each run. |

`npm install`, `dev` and `build` also copy MapLibre's web worker into `public/vendor/` (git-ignored), because bundlers move the file MapLibre expects next to itself.

## Deploying (Vercel)

The app is ready to deploy; these steps need your accounts, so they're yours to run.

1. **Push to GitHub** (the repo has no remote yet) and import it in [Vercel](https://vercel.com/new). Framework: Next.js; no build settings needed (`npm run build` also copies the MapLibre worker).
2. **Environment variables** (Vercel → Settings → Environment Variables):
   - Required: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
   - Recommended: `ORS_API_KEY` (directions), `NOMINATIM_URL` / `OVERPASS_URL` (your own place-search servers). The free public defaults are fair-use only.
   - Optional: `NEXT_PUBLIC_MAP_STYLE_URL`.
3. **Supabase**:
   - Run all migrations (above), including `20261125040000_api_rate_limits.sql`.
   - Authentication → URL Configuration: Site URL = your production URL; add `https://<your-domain>/**` to Redirect URLs.
   - Custom SMTP for account emails; schedule the cleanup jobs with `pg_cron` (below).
4. **Before inviting the public**:
   - Add a CAPTCHA to sign-up (Cloudflare Turnstile → pass the token to `signInAnonymously`), then enable it in Supabase → Attack Protection.
   - Consider a Content-Security-Policy (see the note in `next.config.ts`).
   - Test the email flows (save account, reset password) with your real SMTP.
5. **After deploying**: open the site on a phone (HTTPS gives real GPS), install it (Add to Home Screen), and run `PLAYWRIGHT_BASE_URL=https://<your-domain> npm run test:e2e` against it.

## Production notes

- **Installable app:** `/manifest.webmanifest` plus generated icons (`/icon/192`, `/icon/512`, `/apple-icon`). Phones offer "Add to Home Screen"; it opens full-screen. There's no offline mode (live location needs a connection anyway).
- **Rate limits:** directions 20/min and stop searches 6/min per user, counted in Postgres (`consume_rate_limit`) so they hold across server instances; cached answers don't count. Pins are capped at 200 per member per room; location writes are throttled in the database.
- **Security headers** on every response: `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options: DENY`, `Permissions-Policy` (location for this site only), HSTS.
- **Error pages:** a friendly page for crashes (with Try again), a last-resort page if the app shell fails, and a 404.
- **Phones:** the room's side panel has a handle to give it more of the screen, buttons are finger-sized, the map attribution collapses to an (i) button, and content respects the iPhone home indicator.

## How accounts work

- **Everyone starts as a guest** (Supabase anonymous sign-in): just a name, stored in a browser cookie. Refreshing or restarting the browser keeps you signed in; clearing site data, closing a private window or switching device does not.
- **Save your account** (`/account`): enter an email → confirm the link (`/auth/confirm`) → choose a password. Supabase keeps the same user id throughout, so rooms, ownership and pins stay as they are. Until the email is confirmed nothing changes.
- **Sign in** (`/sign-in`) on another device with the email and password. Signing in from a browser that has a guest session warns first, since that guest's rooms don't move over.
- **Forgot password** (`/forgot-password`) emails a link that lands on `/auth/reset`.
- **Reminders, not walls:** a *Guest · Save account* chip on the home page, a toast after a guest creates a room, a banner in rooms a guest owns, and an account item in the room menu. Guests get *Forget this device* instead of sign-out, with a warning that it can't be undone.
- Whether a password has been set is tracked in the user's metadata (`has_password`), so a saved account that skipped the password step is asked again on `/account`.

## How rooms work

- **Codes** are 8 characters from `ABCDEFGHJKMNPQRSTUVWXYZ23456789`; look-alikes `0 O 1 I L` are never used. Input is case-insensitive and ignores spaces/dashes.
- **Opening `/r/CODE` joins the room.** That's how invite links work; it's a no-op if you're already a member.
- **Guessing is rate-limited:** 10 wrong codes in 10 minutes blocks joining for that user until the window passes.
- **All validation happens in Postgres.** Tables are read-only to clients through Row Level Security (you only see rooms you're in, and profiles of people you share a room with). Writes go through `SECURITY DEFINER` functions: `set_profile`, `create_room`, `join_room`, `leave_room`, `regenerate_room_code`.
- **When the owner leaves,** ownership passes to the earliest member; when the last member leaves, the room is deleted.

## How live location works

- **Sharing is per room** and off by default. Turning it on asks for location permission first; turning it off deletes your stored position.
- **Sending:** the browser watches your position and sends it at most every 3 s, only when you've moved 10 m or more (or accuracy improved a lot), plus a heartbeat every 15 s while standing still. The database also drops updates less than 1 s apart.
- **One write path:** positions go through `update_my_location()`, which only accepts them from members who are sharing. Only the last-known position is stored (no history).
- **Delivery:** a trigger on `member_locations` sends each change to the private Realtime channel `room:<room id>` (Broadcast from Database). The `user_id` in each message comes from the database, and clients have no permission to send broadcasts, so a member can't post a position as someone else.
- **Who can listen:** RLS on `realtime.messages` lets only room members join `room:<id>`, for broadcasts and presence (the online dots).
- **Late joiners and reconnects** load last-known positions from `member_locations`, then follow the live updates.
- **Freshness:** a position under 45 s old counts as live; after 5 minutes the marker fades and shows "last seen". Ages allow for a device whose clock is wrong, measured from the `Date` header on Supabase responses (`packages/core/src/server-clock.ts`).
- **Known limit:** phones pause location when the screen locks or the browser is in the background, so a member's marker goes stale until they come back. A native wrapper would fix that later (see PLAN.md).

## How pins work

- **Private pins** are visible only to their creator; **shared pins** to everyone in the room. RLS enforces this, so a private pin never reaches anyone else's browser.
- **Writes:** clients insert/update/delete `pins` directly. RLS and column grants allow only: adding pins in rooms you belong to, editing/deleting your own pins, and (for the room owner) removing shared pins. The creator is always taken from the session and can't be changed.
- **Live updates:** a trigger broadcasts shared pins on the room channel (`pin_upserted`, `pin_removed`). Making a shared pin private sends `pin_removed`, so it disappears for everyone else.
- **Leaving a room deletes your pins in it.** Each member can have up to 200 pins per room.

## How directions work

- Pick a pin and press **Directions**. The route starts from your live position if you're sharing; otherwise the browser asks for your location once (it isn't shared with the room).
- The browser calls `POST /api/directions`, which only serves signed-in users, validates the request, allows 20 requests per minute per user, caches routes for 10 minutes and keeps provider keys on the server. The rate limit and cache are in memory per server instance (best effort on serverless).
- Car / Walk / Bike, total distance and time, arrival time, and turn-by-turn steps. If the pin is deleted or made private while you're looking at the route, the panel closes.

## How stop suggestions work

- With a route open, press **Find a stop on the way**, pick a category and (on longer trips) where: halfway, or in 30 min / 1 h / 2 h / 3 h.
- `POST /api/stops` recomputes the route on the server, takes the point at that time/distance, and searches places within 300 m–1 km (walk/bike/car) of a stretch of route around it: Nominatim first, Overpass if Nominatim finds fewer than 3.
- For the 20 candidates nearest that point it gets real travel times in one OSRM table call and computes each detour: time(leg start → place → leg end) − time(leg start → leg end).
- Ranking: smallest detour, then closeness to the chosen point, with a small bonus for known opening hours (OpenStreetMap has no ratings). The top 5 appear in the panel and as numbered markers.
- **Add** saves the place as a pin (shared with the room if the destination pin is shared) and re-routes through it; up to 3 stops. Removing a stop from the route keeps its pin.
- Signed-in users only, 6 searches per minute per user, results cached 15 minutes.

## How meetups work

- With two or more people on the map, **Meet in the middle** finds cafés or restaurants that keep the longest trip short. If there's too little near the middle, it looks three times further out.
- **Ask everyone to vote** pins the top places (up to 4) for the room and opens a popup for every member. Closing it leaves a banner to come back to; while navigating, it waits until you're done.
- One vote each, changeable. The vote ends by itself once everyone in the room has voted, or when the person who asked or the room owner ends it. Ties go to the fairer place. The places that lost are unpinned.
- A meetup vote is a normal pin poll with a fixed question (`MEETUP_QUESTION`), so it needs no migration beyond `20261128030000_polls.sql`. It's shown for 12 hours, or until someone who can end it does.
- Then everyone sees **everyone's way there** on the map: one line per trip in the member's colour, by car, on foot or by bike. Only people sharing their location have one. Trips update as people move (at most once a minute).
- **Going together:** people within 1 km of each other get one shared trip, drawn in two colours: the first sets off and picks up the others (up to 4 people). It's only suggested if nobody arrives more than 5 minutes (or 25%) later than on their own. Whoever sets off first can start directions that go via the pick-ups.
- `POST /api/meet/trips` plans all trips at once (one travel-time table, then one route per trip): 8 requests per minute per user, cached 5 minutes, and people asking for the same thing at the same moment share one computation. Positions are sent to the routing provider without names or ids.

## Project layout

```
src/
  app/                    page.tsx (home), r/[code]/page.tsx (room), api/directions, api/stops
  components/
    auth/                 AuthProvider (anonymous session + profile), NameForm
    home/                 create / join forms, your rooms
    map/                  RoomMap (MapLibre, client-only), member markers
    pins/                 pin marker, popup details, add/edit dialog, pin list
    directions/           directions panel (mode, ETA, steps, stops), stop finder
    room/                 room view, live room layout, share toggle, header + menu, member list, dialogs
    ui/                   shadcn/ui components
  hooks/
    use-room.ts           loads a room and keeps it in sync via Supabase Realtime
    use-room-channel.ts   live positions + shared pins (broadcast) and presence for a room
    use-location-sharing.ts  watches the device position and sends it, throttled
    use-directions.ts     route to a pin from your position, through optional stops
    use-stop-finder.ts    stop search for the current route
  lib/
    supabase/             browser + server clients, DB types
    room-code.ts          normalize / validate / format codes
    rooms.ts              room data access
    locations.ts          location data access + payload parsing
    pins.ts               pin data access, icons/colors, form + payload schemas
    geo/                  distance, accuracy circles, send throttling, freshness
    routing/              RoutingProvider interface, OpenRouteService + OSRM providers
    directions.ts         /api/directions client + distance/duration formatting
    server/               in-memory cache + rate limiter, shared route cache, session helper
    places/               PlacesProvider: Nominatim, Overpass, fallback chain
    stops/                stop categories, route geometry, ranking, findStops, /api/stops client
  proxy.ts                refreshes the Supabase auth cookie
supabase/migrations/      schema, RPCs, RLS, Realtime authorization
supabase/tests/           PGlite checks for the migrations (npm run test:db)
tests/e2e/                Playwright multi-user tests (npm run test:e2e)
```

DB types in `packages/core/src/database.types.ts` are hand-written for now. Once the Supabase CLI is linked, regenerate them with `npx supabase gen types typescript --linked`.
