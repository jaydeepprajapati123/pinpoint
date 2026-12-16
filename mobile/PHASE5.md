# Phase 5: SOS, notifications and battery

**Status:** built. The website and the app's screens were run together in the same room, in a browser, with a
fake backend and stand-ins for notifications, GPS and the battery. The database part was tested in a local
Postgres. No real notification has been sent, and nothing here has run on a phone or against the real Supabase
project yet.

## Before testing

Notifications need steps 1 to 4. Without them the rest still works, and SOS alerts reach people who have the
room open.

1. **Run the migration** `supabase/migrations/20261215000000_sos_and_push.sql` in the Supabase SQL Editor. It
   turns on `pg_net`, which the database uses to send notifications. Check under Database > Extensions that
   `pg_net` is on. The migration only adds things, so the current website keeps working.
2. **Set up Firebase**, which Android needs to receive notifications. In the
   [Firebase console](https://console.firebase.google.com), create a project, add an Android app with the package
   `com.pinpoint.mobile.dev`, and download `google-services.json` into `pinpoint/mobile`. Then give it to the
   build, from `pinpoint/mobile`:
   `npx eas-cli@latest env:set preview --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --visibility secret`
3. **Let Expo send through Firebase.** In the Firebase console, open Settings > Service accounts and generate a
   private key. Upload it on [expo.dev](https://expo.dev) under Project settings > Credentials > Android >
   `com.pinpoint.mobile.dev` > FCM V1 service account key. Anyone with this key can notify your users: never
   commit or share it. Git ignores the file names Firebase uses.
4. **Make a new Android build** from `pinpoint/mobile`:
   `npx eas-cli@latest build --profile preview --platform android`. This phase adds native code, so older builds
   can't run it. If the build log says "No google-services.json", step 2 didn't work.
5. **Release the website**, so that an SOS sent from it is stored too.

## Phone tests

Use two phones with different accounts in the same room, and the website as a third person.

| # | Do this | Pass when |
|---|---|---|
| 1 | Open a room and tap **Turn on notifications** | The phone asks, and Room options then says alerts reach you |
| 2 | Lock phone B. Send an SOS from phone A | **Phone B lights up, rings and vibrates** |
| 3 | Tap that notification | The room opens, with A on the map and a red banner |
| 4 | Swipe Pinpoint away on phone B, lock it, and send another SOS after a minute | It still arrives |
| 5 | Close Pinpoint on phone A while the SOS is active | B and the website still show it |
| 6 | Tap **I'm safe** on phone A | Banner and marker disappear everywhere, and locked phones are told |
| 7 | Send an SOS in flight mode, then go online | It says it's still sending, and then goes out by itself |
| 8 | Lock phone B and write in the chat. Tap the notification | Sender and text are shown, and the chat opens |
| 9 | Share the location on phone A, lock it, and walk to a shared pin | Phone B is told once that A arrived |
| 10 | Receive a chat message with the room open | No notification, only the message in the app |
| 11 | Turn off **Messages** under Room options > Choose what you get | Messages are silent and an SOS still rings |
| 12 | Let a phone that's sharing drop to 20% | A red percentage shows on its marker, and in the list, also while it's locked |
| 13 | Sign out on phone B, then write in the chat | Phone B gets nothing |
| 14 | Leave phone B locked for an hour, then send an SOS | It arrives within a few seconds |

Tests 2, 4 and 14 matter most, and only real phones can show them. Some brands (Xiaomi, Oppo, Vivo, OnePlus) stop
closed apps to save battery; if 4 or 14 fail there, allow Pinpoint to run in the background and note the model.

## How it fits together

| File | What it does |
|---|---|
| `supabase/migrations/20261215000000_sos_and_push.sql` | Stores SOS alerts, batteries and phones; notices arrivals; sends the notifications |
| `packages/core/src/use-sos.ts`, `sos.ts` | Sending, updating and ending an SOS, shared by both apps |
| `src/lib/push.ts` | Permission, registering the phone, and what a tap opens |
| `src/lib/battery.ts`, `battery-report.ts` | Reads the battery, and stores it while the phone is locked |
| `src/components/sos.tsx` | The SOS button and banners |
| `src/components/push-settings.tsx` | The offer to turn on notifications, and its place in the room options |
| `app.config.js` | Adds the Firebase file to the build |

The database sends notifications itself, through Expo's push service, when a row is added. So they also go out
when the sender uses the website, and no server key is needed.

## Good to know

- **An SOS doesn't call emergency services.** The app says so before sending.
- **An SOS stays until "I'm safe"**, or until there has been no news from that phone for 24 hours. It shares your
  exact position even if location sharing is off.
- **What leaves your database:** names, the room's name and the text of chat messages pass through Expo, and
  Google or Apple, to reach a phone. Positions are never in a notification. Mention this in the privacy policy.
- **Arrivals** count at pins shared with the room, for people who share their exact location, and at most once
  per 10 minutes for each person and pin.

## Known limits

- **A notification that fails to send isn't tried again.** If Expo's service is down at that moment, only people
  with the room open see the SOS.
- **Silent or Do Not Disturb mode applies to SOS alerts too.** Android lets people exempt the "SOS alerts" channel
  in the phone's settings. On iPhone, breaking through a silent phone needs Apple's approval.
- **While Pinpoint is closed, the SOS keeps its last position**, unless the sender also shares their location.
- **The website can't notify** while it's closed.
- **iPhone** notifications need an Apple developer account, like the iPhone build itself.

## Not in this phase

- Deleting your account, reporting and blocking people, the privacy policy and the store release: Phase 6.
