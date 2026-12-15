# Phase 0: prove the risky parts on a real phone

A small test app that answers three questions before we build the full one: does the map run well, does
styling work, and does sharing survive an hour with the phone locked? See
[MOBILE_PLAN.md](../MOBILE_PLAN.md).

**Status:** the code is ready and bundles for Android and iOS. It hasn't run on a phone yet.

**Since Phase 2**, the test controls are in the room's bottom sheet: drag it up and tap **Show phone test
tools**.

## 1. Build the Android app

Run these in `pinpoint/mobile`. You need a free [Expo account](https://expo.dev/signup).

```powershell
npx eas-cli@latest login
npx eas-cli@latest init
npx eas-cli@latest env:push preview --path .env.local
npx eas-cli@latest build --profile preview --platform android
```

- `init` creates the Expo project and writes its ID to `app.json`.
- `env:push` uploads the Supabase URL and publishable key (public values) so the cloud build has them.
- If `build` asks about an Android keystore, let Expo generate one.

When it finishes, open the link on the phone and install the app. Android asks you to allow installs from
your browser.

**For coding with live reload**, use `--profile development` instead, then `npm start` with the phone on the
same Wi-Fi. Don't use that build for the tests below: it loads its code from this PC.

## 2. Tests

Open the same room on the website in a second browser to watch the phone from there.

| # | Test | Passes when |
|---|---|---|
| 1 | Join with a name and a room code | The room opens and the status says `live` |
| 2 | Share and walk around | The website shows you moving |
| 3 | **Share, lock the phone, leave it still for 15 min** | "Times not live" stays at 0 |
| 4 | **Share, lock the phone, travel for 1 hour** | "Times not live" is 3 or less, and battery drops 10% or less |
| 5 | Share, tap **Stop sharing in 2 min**, lock the phone | You disappear from the website after about 2 min |
| 6 | Share, then swipe the app away | Write down whether the website still shows you moving |
| 7 | Turn on airplane mode for 2 min, then off | Sharing picks up again without opening the app |
| 8 | Turn on Approximate and share | The website shows you up to about 350 m from your real spot |
| 9 | Switch on "20 moving people" and drag the map | It stays smooth, ideally on a cheap phone |
| 10 | Switch the phone to dark mode | App and map turn dark |

Leave test 4 running past one hour so it also crosses a login token renewal.

The **Current test** / **Last test** panel in the test tools shows the numbers. Send a screenshot of it after tests 3 and 4, with the
phone model and Android version.

**If tests 3 or 4 fail:** some brands (Xiaomi, Oppo, Vivo, OnePlus, Samsung) stop background apps. Set the
app's battery use to *Unrestricted*, repeat, and note both results.

### A second person without a second phone

From `pinpoint/` (creates a guest user in your Supabase project):

```powershell
node --env-file=.env scripts/simulate-member.mjs ABCD2345 --seconds 600
```

## 3. What we already know

- **"While using the app" permission is enough** on both platforms. Sharing starts from an open screen, and
  Android keeps it alive with a notification, so we don't need the stricter "Always" permission.
- **Standing still:** the phone is asked for a position every 5 s even without movement, which should keep the
  web's 15 s heartbeat going. Test 3 confirms it and test 4 shows the battery cost.
- **Sharing is app-wide.** It sends to every room with sharing on, and timed sharing ends with the phone locked.
- **The session key must be readable while the phone is locked.** The default iOS setting would have blocked it.
- **Code sharing works:** both apps use the same logic, now in `packages/core`.

## 4. Where things are

| File | What it does |
|---|---|
| `src/lib/share-engine.ts` | Decides what is sent, to which rooms, and when sharing ends (tested) |
| `src/lib/background-sharing.ts` | Connects it to the phone: permissions, background task, notification |
| `src/lib/session-storage.ts` | Encrypted session that can be read while locked |
| `src/components/room-map.tsx` | Native map |
| `metro.config.js`, `tsconfig.json` | Let the app use `../packages/core` |

`npm test`, `npm run typecheck` and `npx expo-doctor` check the app. The app ID `com.pinpoint.mobile.dev` is a
placeholder; choose the real one before release.
