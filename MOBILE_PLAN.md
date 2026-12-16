# Pinpoint Mobile: React Native Conversion Plan

Build a native iOS + Android app with the same features as the web app, plus what the web can't do: sharing location with the phone locked, and push alerts. The web app stays live, and both use the same Supabase project, so web and mobile users can be in the same room.

**Status:** Phases 0 to 5 are built but not yet tested on a phone (see [PHASE0](mobile/PHASE0.md), [PHASE1](mobile/PHASE1.md), [PHASE2](mobile/PHASE2.md), [PHASE3](mobile/PHASE3.md), [PHASE4](mobile/PHASE4.md) and [PHASE5](mobile/PHASE5.md)). Based on the code on `main` and package versions checked on 14 Dec 2026.

---

## 1. Approach

- **Rebuild the screens, reuse the logic.** The UI (about 8,800 lines in `src/components`) uses HTML, CSS and browser gestures, so it gets rewritten. Most of `src/lib` (about 3,400 lines: rooms, pins, chat, polls, ETA, geofences, navigation maths) is plain TypeScript and gets shared.
- **Keep the backend.** Tables, security rules, database functions and Realtime channels work as they are. Changes are additions only.
- **Keep the Next.js API** for directions, stops, meeting points and weather. It holds the provider keys, so the phone calls the deployed site.

### Why not wrap the website?
`PLAN.md` suggested a Capacitor wrapper. That would be faster, but the map, bottom sheet and navigation would still run in a web view. React Native costs more up front and gives a native map, gestures and background location.

---

## 2. Tech stack

| Concern | Web today | Mobile |
|---|---|---|
| Framework | Next.js 16, React 19.3.0 | **Expo SDK 58** (React Native 0.88, React 19.3.0, the same React as the web) |
| Screens / links | App Router | **Expo Router** |
| Map | MapLibre GL JS | **`@maplibre/maplibre-react-native` 11** with the same OpenFreeMap styles |
| Styling | Tailwind 4 + shadcn (Base UI) | **NativeWind 4** + our own small component set |
| Bottom sheet | Custom, pointer events | `@gorhom/bottom-sheet` |
| Location | `navigator.geolocation` | `expo-location` + `expo-task-manager` |
| Voice / screen on | `speechSynthesis`, Wake Lock | `expo-speech`, `expo-keep-awake` |
| Battery / vibration | Battery API, `navigator.vibrate` | `expo-battery`, `expo-haptics` |
| Toasts / icons | sonner, lucide-react | `sonner-native`, `lucide-react-native` |
| Local settings | `localStorage` | `expo-sqlite` key-value store (synchronous, like `localStorage`) |
| Session | Cookies (`@supabase/ssr`) | `supabase-js`, encrypted on the device, key in `expo-secure-store` |
| Alerts | In-app toasts only | + `expo-notifications` |
| Builds | Vercel | **EAS Build** (cloud) |

- **Expo Go won't work**, because MapLibre is a native module. We install our own development build on the phone once, then code changes reload live.
- **NativeWind 4 uses Tailwind 3**, while the web uses Tailwind 4. NativeWind 5 supports Tailwind 4 but is still a release candidate. Class names mostly carry over; the `oklch()` colours in `globals.css` must be converted to hex.

---

## 3. Code layout

The web app stays where it is, so the Vercel setup doesn't change.

```
pinpoint/
  src/                  web app (unchanged location)
  packages/core/        NEW: shared logic moved out of src/lib, with its tests
  mobile/               NEW: Expo app
    src/app/            screens
    src/components/  src/lib/
  supabase/             shared
```

| Code | Plan |
|---|---|
| `room-code`, `schemas`, `eta`, `convoy`, `polls`, `chat`, `pins`, `reactions`, `presence`, `rooms`, `locations`, `geo/*` maths, `navigation/progress`, `routing/types`, `weather`, `stops/*` and `meet/*` logic, DB types | **Share** through `packages/core` |
| `directions.ts`, `stops/client.ts`, `meet/client.ts` | **Share** after small fixes (below) |
| `use-room`, `use-room-channel`, `use-directions`, `use-stop-finder`, `use-arrival-alerts` | **Adapt:** logic stays, browser calls go |
| `use-location-sharing`, `use-navigation`, `use-battery`, `theme`, `clipboard`, `geolocation` | **Rewrite** on native APIs |
| `lib/server`, `lib/places`, routing providers, `app/api` | **Stay on the web server** |
| `components/*` | **Rewrite** |

Fixes needed before sharing:
- Shared code calls `getSupabaseBrowserClient()` directly. Each app should supply its own client instead.
- The four API calls use relative URLs (`/api/directions`), which have no meaning on a phone. They need a base URL and a login token.
- `err instanceof DOMException` can crash where `DOMException` doesn't exist. Check `err.name` instead.
- Messages such as "Refresh the page" need mobile wording.
- Exclude `mobile/` from the web's TypeScript, ESLint and Vercel upload.

---

## 4. Screens

| Web | Mobile |
|---|---|
| `/` | Home: create, join, my rooms |
| `/r/[code]` | Room: full-screen map, bottom sheet (members, pins, polls, meeting point, directions), dock |
| Chat panel | Full-height sheet |
| Invite dialog | Native share sheet + QR code |
| Pin popups and dialog | Bottom sheets (map popups are cramped on phones) |
| Navigation overlay | Full-screen navigation |
| `/sign-in`, `/account`, `/forgot-password` | Native screens |
| `/auth/confirm`, `/auth/reset` | **Stay on the web** (§5.3) |

`live-room.tsx` is 1,162 lines and `room-map.tsx` is 939. Split them by feature (sharing, SOS, convoy, navigation, chat) rather than porting them as single files.

---

## 5. The hard parts

### 5.1 Background location (highest risk, main benefit)
Today, sharing runs inside the open room page. On mobile it becomes an app-wide service:
- Android shows a permanent "Sharing your location" notification; iOS shows its location indicator.
- **It sends to every room with sharing on**, not just the open one. It keeps the existing rules: 3 s minimum, 10 m movement, and the approximate ~500 m mode.
- **Timed sharing must end in the background.** Today a timer in the open room does that.
- It stops on sign-out, on leaving or being removed, and when the server replies `not_sharing`.
- The session must be readable while the phone is locked and must refresh itself, otherwise sharing dies when the token expires.

**Open question:** the web re-sends your position every 15 s while you stand still. Phones may not wake the app that often, and members look stale after 5 minutes. Test on real phones in Phase 0. If it can't be kept up at a reasonable battery cost, show "Stopped here since 14:05" instead of fading people out.

**Permissions:** aim for "While using the app" with sharing started in the foreground, and ask for "Always" only if testing shows it's needed. "Always" brings stricter store review.

### 5.2 Login for the API
`getServerSession()` also accepts `Authorization: Bearer <token>`, verified the same way as the website's cookies. Rate limits keep working because they count per user. **Deploy the website with this change before testing directions in the app.**

### 5.3 Accounts and email links
- Guest sign-in, email sign-in and "Save your account" use the same Supabase calls.
- **Email links keep opening the website.** The person confirms there, then returns to the app, which re-checks the account as the web does on window focus. Password reset also finishes on the web.
- This needs the `token_hash` email templates from the README. Also update the **Confirm signup** template, which the README doesn't mention.
- A web guest is not the same user in the app. They must save their account on the web, then sign in on mobile.
- Google sign-in goes through the system browser. If iOS offers Google, Apple will expect an equivalent such as **Sign in with Apple**.

### 5.4 Map
- Sources and layers (route, accuracy circles, travelled line) map across almost one to one.
- Member grouping uses the synchronous `map.project()`. The native call is asynchronous, so calculate grouping from zoom and coordinates in shared code instead.
- Animated markers are the main performance risk. Test 20 moving members on a cheap Android phone.

### 5.5 Realtime
- Drop the Web Worker option and reconnect when the app returns to the foreground. The channel hook already reloads everything on reconnect.
- **Presence disappears when the app is suspended.** ETA, battery, convoy and **SOS** all travel through presence, so a locked phone neither sends nor receives an SOS. SOS therefore needs a database record plus a push (§6).

---

## 6. Backend additions

| Change | Why |
|---|---|
| Bearer login in `getServerSession()` | Mobile API access |
| `/.well-known` files for Apple and Android | `https://<domain>/r/CODE` opens the app, or the website if it isn't installed |
| `push_tokens` table + a sender function | Push alerts |
| `sos_alerts` table | SOS reaches locked phones and survives the sender's app closing |
| Delete account (function + button) | Apple requires it in the app, and Google requires it too. **Neither app has it today** |
| Report message / block user | Stores expect this for apps with chat. **Missing today** |
| Privacy policy page | Required by both stores, especially for location |

---

## 7. Phases

Rough effort for one developer, about 8 weeks in total. Phase 0 may change these numbers.

| # | Phase | Done when | Days |
|---|---|---|---|
| 0 | **Prove the risky parts** | A development build on a real phone shows the map, NativeWind works, and location reaches a room for 1 hour with the phone locked | 4 |
| 1 | **Shared code, login, rooms** | `packages/core` is in use and all web tests still pass; guest and email sign-in; create, join, leave; invite links open the app | 6 |
| 2 | **Live map and sharing** | Web and mobile users see each other move; background, timed and approximate sharing work | 8 |
| 3 | **Pins and room tools** | Pins, reactions, chat, polls, member list, owner controls, invite + QR | 6 |
| 4 | **Directions and navigation** | Routes, stops, weather, meeting point, spoken navigation, re-routing, convoy, ETA | 7 |
| 5 | **SOS and push** | SOS reaches a locked phone; pushes for chat and arrivals; battery badges | 4 |
| 6 | **Store release** | Account deletion, report/block, privacy policy, accessibility, dark mode, crash reporting, beta test, submission | 6 |

Phases 0–2 already give a useful beta: the live map with real background sharing.

### Testing
- Existing unit tests move with the shared code; the database tests gain the new tables.
- `scripts/simulate-member.mjs` already acts as a second person in a room, which suits mobile testing.
- **Maestro** for the main flows on a device: join, share, add pin, leave.
- By hand: locked phone, no signal, low-power mode, permission denied, app killed, and a one-hour battery drive.

---

## 8. What you need to provide

- **Apple Developer account** (paid yearly). Needed for iPhone testing and release.
- **Google Play developer account** (one-time fee). Newer personal accounts must run a closed test before release.
- **Expo account** for cloud builds. This PC runs Windows, so iPhone builds must be made in the cloud and tested on a real iPhone.
- **An Android phone**, or Android Studio with an emulator. No Android tools were found on this PC.
- **The production web domain**, for the API address and invite links.
- **Proper map-data services before launch.** Directions and stop search default to free public servers meant for light use, and an app store release can exceed that.

---

## 9. Decisions

Defaults apply unless you change them.

1. **Platforms:** both iOS and Android, *testing on Android first*, since it needs no paid account.
2. **First release:** *full feature parity (Phases 0–6)*, or an earlier beta after Phase 2.
3. **Repository:** *same repo*, so shared code stays in one place.
4. **Google sign-in:** *leave out of the first release*. It's off on the web by default, and this avoids the Apple sign-in work.
5. **App name and ID:** "Pinpoint" may already be taken in the stores. The app ID can't change after release, so choose it before Phase 6.

**Next step:** run the new migration and set up Firebase (see [PHASE5](mobile/PHASE5.md)), make a new Android build and test Phases 0 to 5 on two phones, then Phase 6.
