# Phase 1: shared code, sign-in, rooms, invite links

**Status:** built. The screens were checked in a browser against a fake backend. Nothing here has run on a
phone or against the real Supabase project yet.

## Before testing

1. **Make a new Android build**, from `pinpoint/mobile`: `npx eas-cli@latest build --profile preview --platform android`.
   The Phase 0 app can't show these screens.
2. **Deploy the website** with `public/.well-known/assetlinks.json` in it. Android checks that file when the
   app is installed, so deploy first, then install. Until then, invite links open the website instead.
3. **In Supabase → Authentication:**
   - *URL Configuration*: `https://pinpoint-group.vercel.app/**` is in Redirect URLs.
   - *Emails → Templates*: **Confirm signup**, **Change Email Address** and **Reset Password** use the
     `token_hash` links from the [README](../README.md). With the default templates, a link requested in the
     app shows an error on the website, because it only works in the browser that asked for it.

## Phone tests

| # | Do this | Pass when |
|---|---|---|
| 1 | Continue as guest, enter a name | You see "Hi, …" |
| 2 | Tap a text field near the bottom of the screen | The keyboard doesn't cover it |
| 3 | Create a room, go back | The room is under **Your rooms** |
| 4 | Join a room made on the website, then leave it | You're listed on the website, then gone |
| 5 | Tap **Invite**, send the link to yourself, open it | The app opens in that room (needs step 2 above) |
| 6 | Open an invite link while signed out | You're asked to sign in, then land in the room |
| 7 | Save the guest account: email, link, password | Rooms are still there, and you can sign in on the website |
| 8 | Create a new account with email | After confirming on the website, you can sign in to the app |
| 9 | Share your location, then sign out | The sharing notification disappears and the website shows you stopped |
| 10 | Turn on airplane mode and reopen the app after an hour | It says it's still trying to connect, not "Get started" |

The [Phase 0 tests](PHASE0.md) still need doing. Their controls are under **Show phone test tools** in the room.

## How it fits together

- `packages/core/src` holds the code both apps use, imported as `@pinpoint/core/…`. It never touches the
  browser or the phone directly: each app calls `setPlatform()` once (`src/lib/platform.ts` in each).
- `packages/core/src/auth.tsx` is the one sign-in implementation for both apps.
- `mobile/src/app` holds the screens. `r/[code].tsx` is where invite links land.
- The site address is in `app.json` twice: `extra.siteUrl` and `android.intentFilters`. Change both
  together.
- Changing the app ID or signing key means updating `public/.well-known/assetlinks.json`.

## Not in this phase

- **iPhone invite links** need an Apple Developer account, because the website's file must name its team ID.
- **Directions from the app** need the API to accept a login token. That comes with directions in Phase 4.
