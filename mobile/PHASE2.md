# Phase 2: live map and sharing

**Status:** built. The website and the app's screens were run together in one room, in a browser, with a fake
backend and stand-ins for the map and GPS. Nothing here has run on a phone or against the real Supabase
project yet.

## Before testing

Make a new Android build from `pinpoint/mobile`: `npx eas-cli@latest build --profile preview --platform android`.
This phase adds native code, so older builds can't show it. It needs no database or website changes.

## Phone tests

Open the same room on the website to act as the second person.

| # | Do this | Pass when |
|---|---|---|
| 1 | Share from the website, then from the phone | Each side sees the other on the map, and both move |
| 2 | Drag the sheet between its three heights, scroll the list, drag the map | Each one moves without the others |
| 3 | Tap a person on the map, then tap empty map | Their card opens, then closes |
| 4 | Drag the sheet fully open and tap someone in the list | The sheet drops and the map goes to them |
| 5 | Zoom out until people overlap, then tap the group | They merge into one marker, and the tap zooms in |
| 6 | While sharing, switch to **Approximate** | The website shows the rough spot within a few seconds, never the exact one again |
| 7 | Close the app fully and reopen it | Approximate is still selected |
| 8 | Share for **1 h** and lock the phone | You disappear from the website after about an hour |
| 9 | Lock the phone for 10 min while the website user moves, then unlock | Their position catches up within a few seconds |
| 10 | Turn off the phone's location while sharing | The app says the room can't see you move |
| 11 | Refuse the location permission | The app explains it and **Open settings** works |
| 12 | Walk or drive | Your marker shows direction and speed, and nothing is cut off at its edges |
| 13 | Switch on "20 moving people" and drag the map | It stays smooth |
| 14 | Use dark mode, and the largest text size | Everything is readable |

Tests 2, 5, 12 and 13 matter most, because the browser check can't show how the native map and gestures behave.
The [Phase 0 tests](PHASE0.md) (locked phone, battery) still need doing.

## How it fits together

| File | What it does |
|---|---|
| `packages/core/src/use-room-channel.ts` | Live updates for a room, shared by both apps |
| `src/components/room-screen.tsx` | Room layout: map, header, bottom sheet |
| `src/components/room-map.tsx` | Map, markers, accuracy circles, camera |
| `src/components/share-controls.tsx` | Sharing switch, timer, exact or approximate, problem messages |
| `src/lib/cluster.ts` | Decides who is merged into one marker (tested) |
| `src/lib/share-engine.ts` | Decides what is sent and when sharing ends (tested) |
| `src/lib/reconnect.ts` | Reopens the live connection after 30 s or more in the background |

## Known limits

- **A timer is checked when a position arrives**, or every 30 s while the app is open. If the phone is locked
  with no GPS signal, sharing can end late: at the next position or when the app is opened.
- **Locked phones look offline.** The green "online" dot needs a live connection, which phones cut in the
  background. Positions still arrive.

## Not in this phase

- Pins, chat, polls, owner controls and arrival alerts: Phase 3.
- "Until I arrive" timer, directions and ETA: Phase 4.
- SOS and battery badges: Phase 5.
