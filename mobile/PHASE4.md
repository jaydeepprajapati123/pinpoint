# Phase 4: directions and navigation

**Status:** built. The website and the app's screens were run together in the same room, in a browser, with a
fake backend, made-up routes and stand-ins for the map, GPS and voice. Nothing here has run on a phone, with
real routes or against the real Supabase project yet.

## Before testing

1. **Release the website first.** The app asks the live site for routes, stops, weather and meeting places, and
   the site only accepts the app's login after this phase's change. Until then the app says your session
   expired when you ask for directions.
2. **Make a new Android build** from `pinpoint/mobile`:
   `npx eas-cli@latest build --profile preview --platform android`. This phase adds native code for voice and
   for keeping the screen on, so older builds can't run it.

There are no database changes.

## Phone tests

Have the website open in the same room as the second person. Do the driving tests as a passenger.

| # | Do this | Pass when |
|---|---|---|
| 1 | Tap a pin, then **Directions**, without sharing your location | The whole route shows above the lowered sheet, with time and distance |
| 2 | Raise the sheet. Switch between Car, Walk and Bike | Each gives its own time, and the weather appears |
| 3 | **Find a stop on the way**, pick Fuel, tap a place, add it | The route goes through it, and the pin shows on the website |
| 4 | Press **Start** and walk or drive the route | The map tilts, turns with you and moves smoothly; the arrow stays on the road |
| 5 | Listen with the phone's volume up | Turns are announced early and again at the turn |
| 6 | Drag the map, then tap the re-center button. Tap the map button | It stops following, follows again, and shows the rest of the route |
| 7 | Take a wrong turn | It says "Rerouting" once and continues on a new route |
| 8 | Leave the phone alone for several minutes | The screen stays on |
| 9 | Share your exact location while navigating to a shared pin | The website shows your arrival time |
| 10 | Turn on **Lead a convoy**, start, and join from the website. Then swap sides | Each side sees who is ahead or behind |
| 11 | Choose **Until I arrive**, then arrive | Arrival is announced and sharing turns off |
| 12 | Tap a quick update, and open chat from a message while navigating | The room gets the update, and closing chat returns to navigation |
| 13 | With two people sharing: **Meet in the middle**, then ask everyone to vote | Both can vote, and everyone's way to the winner is drawn |
| 14 | Android: press Back with directions open, and while navigating | The first closes directions, the second leaves navigation; you stay in the room |
| 15 | Navigate for 30 minutes | Note the battery use and whether the phone gets hot |

Tests 4 to 7 matter most: a browser can't show how the native map moves, what real GPS does, or how the voice
sounds.

## How it fits together

| File | What it does |
|---|---|
| `packages/core/src/use-trip.ts` | Directions, stops, navigation, arrival times and convoys, shared by both apps |
| `packages/core/src/use-navigation.ts` | Follows your position along the route, and decides what to say and when to re-route |
| `src/lib/trip-device.ts` | Position, voice and keeping the screen on (the website has its own) |
| `src/lib/use-navigation-camera.ts` | Moves the map along with you |
| `src/components/directions-panel.tsx` | Route summary, stops, weather, convoy |
| `src/components/navigation-overlay.tsx` | Turn-by-turn screen |
| `src/components/route-layers.tsx` | Lines on the map |
| `src/components/meeting-point.tsx`, `meetup.tsx` | Suggested places, the vote and everyone's trips |
| `pinpoint/src/lib/server/session.ts` | Lets the app use the website's API with its login |

## Known limits

- **Navigation works while the app is on screen.** Locked or in another app, it doesn't speak or move on. Sharing
  your location does keep running.
- **Others see your arrival time only while your app is open**, for the same reason.
- **iPhone:** nothing is spoken while the ring/silent switch is on silent.
- **Routes and places come from free public services** that can be slow or busy. Switch to a proper provider
  before a store release.

## Not in this phase

- SOS, push notifications and battery badges: Phase 5.
