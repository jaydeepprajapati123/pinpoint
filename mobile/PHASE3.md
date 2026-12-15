# Phase 3: pins and room tools

**Status:** built. The website and the app's screens were run together in the same rooms, in a browser, with a
fake backend and stand-ins for the map and GPS. Nothing here has run on a phone or against the real Supabase
project yet.

## Before testing

Make a new Android build from `pinpoint/mobile`: `npx eas-cli@latest build --profile preview --platform android`.
This phase adds native code (for icons and the QR code), so older builds can't show it. It needs no new database
changes or website release.

## Phone tests

Open the same room on the website to act as the second person.

| # | Do this | Pass when |
|---|---|---|
| 1 | Tap **Pin**, then the map. Separately, hold a finger on the map | Both open the form, and the pin's tip lands where you touched |
| 2 | Add one pin for everyone and one only for you | The website shows only the first |
| 3 | Stand at a pin while sharing. Tap your bubble, then the part of the pin above it | The first tap opens you, the second the pin |
| 4 | Zoom out until pins overlap, then tap the group | They merge into one marker, and the tap zooms in |
| 5 | Edit, react to and delete pins on both sides | Each side follows within a second or two |
| 6 | Open chat, type several lines and send | The keyboard never covers the box or the Send button |
| 7 | Hold one of your messages | It asks, then deletes it everywhere |
| 8 | Send messages from the website with chat closed | A message appears at the top and the Chat button counts them |
| 9 | Start a poll, vote on both sides, close it | Votes and names match, and the winner has a trophy |
| 10 | Invite: scan the code with another phone's camera | It opens this room |
| 11 | As the owner: lock, make a new code, remove someone, close the room | Each one takes effect on the website right away |
| 12 | Walk to a shared pin with the other phone or the website watching | It says you arrived, and the list says "At" the pin's name |
| 13 | Android: press Back with chat or a form open | Only the panel closes; you stay in the room |
| 14 | Use dark mode, the largest text size, and TalkBack | Everything is readable and reachable |

Tests 1, 3, 4, 6 and 13 matter most, because the browser check can't show how the native map, keyboard and Back
button behave. The tests for [Phase 0](PHASE0.md) and [Phase 2](PHASE2.md) still need doing.

## How it fits together

| File | What it does |
|---|---|
| `src/components/room-screen.tsx` | Holds the open panel, and connects the room's data to each part |
| `src/components/panel.tsx` | Full-screen panel used by chat, forms, invite and options |
| `src/components/room-map.tsx` | Map with people and pins, and picking a spot for a new pin |
| `src/lib/hit-test.ts` | Decides which marker was tapped when they overlap (tested) |
| `src/components/{pin,poll}-*.tsx`, `polls.tsx` | Pins, reactions and polls |
| `src/components/chat-panel.tsx` | Chat |
| `src/components/invite-panel.tsx`, `src/lib/qr.ts` | Code, link and QR code (tested) |
| `src/components/room-options.tsx` | Owner controls, your account, leaving |
| `src/lib/use-room-news.ts` | Announces messages, polls and arrivals |
| `packages/core/src/use-arrival-alerts.ts` | Works out arrivals, shared by both apps |

Panels are ordinary views, not React Native's `Modal`: on Android a `Modal` isn't told when the keyboard opens.

## Known limits

- **Announcements need the app open.** With the phone locked or in another app, nothing is shown. Push
  notifications come in Phase 5.
- **A message at the top covers the handle of a fully open sheet** for five seconds. Tap it to put it away.

## Not in this phase

- Directions to a pin and ETA: Phase 4.
- SOS, push notifications and battery badges: Phase 5.
