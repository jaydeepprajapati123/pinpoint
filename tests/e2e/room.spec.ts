import { expect, test, type Browser, type Page } from "@playwright/test";

// Two people in Panaji, Goa, ~600 m apart.
const ALICE_AT = { latitude: 15.4989, longitude: 73.8278 };
const BOB_AT = { latitude: 15.4952, longitude: 73.8231 };
const run = Date.now().toString(36).slice(-5);
const ALICE = `E2E Alice ${run}`;
const BOB = `E2E Bob ${run}`;

/** A separate browser profile (own cookies = own anonymous user) with location allowed. */
async function person(browser: Browser, at: { latitude: number; longitude: number }) {
  const context = await browser.newContext({ geolocation: at, permissions: ["geolocation"] });
  return { context, page: await context.newPage() };
}

/** Signs in as a guest, from the home page or an invite link. */
async function enterAsGuest(page: Page, name: string) {
  await page.getByRole("button", { name: /^(Continue|Join) as guest$/ }).click();
  await page.getByLabel("Your name").fill(name);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
}

const members = (page: Page) => page.locator('section[aria-labelledby="members-heading"]');
const pins = (page: Page) => page.locator('section[aria-labelledby="pins-heading"]');

/** Adds a pin with "Add pin" + a click on the map, then the dialog. */
async function addPin(page: Page, title: string, shared: boolean) {
  await page.getByRole("button", { name: "Add pin", exact: true }).click();
  // Right of the side panel, and clear of the middle where markers and the last pin sit.
  await page.locator(".maplibregl-canvas").click({ position: { x: 700, y: 250 } });
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill(title);
  if (shared) await dialog.getByRole("radio", { name: "Everyone in the room" }).click();
  await dialog.getByRole("button", { name: "Add pin" }).click();
  await expect(dialog).toBeHidden();
}

test("two people share a room: join, live location, shared and private pins, close", async ({ browser }) => {
  const alice = await person(browser, ALICE_AT);
  const bob = await person(browser, BOB_AT);

  // Alice picks a name and creates a room.
  await alice.page.goto("/");
  await enterAsGuest(alice.page, ALICE);
  await alice.page.getByLabel("Room name").fill(`E2E room ${run}`);
  await alice.page.getByRole("button", { name: "Create room" }).click();
  await alice.page.waitForURL(/\/r\/[A-Z0-9]{8}$/);
  const roomUrl = alice.page.url();

  // Bob opens the invite link, enters a name and is in.
  await bob.page.goto(roomUrl);
  await expect(bob.page.getByText("You're invited to a room")).toBeVisible();
  await enterAsGuest(bob.page, BOB);
  await expect(bob.page.getByRole("heading", { name: `E2E room ${run}` })).toBeVisible();

  // Alice sees Bob join without reloading.
  await expect(members(alice.page).getByText(BOB)).toBeVisible();

  // Alice shares her location; Bob sees her marker and the Live badge.
  await alice.page.getByRole("switch", { name: "Share my location" }).click();
  await expect(alice.page.getByRole("switch", { name: "Share my location" })).toBeChecked();
  await expect(bob.page.getByRole("button", { name: ALICE, exact: true })).toBeVisible();
  await expect(members(bob.page).getByText("Live")).toBeVisible();

  // A shared pin reaches Bob; a private one doesn't.
  await addPin(alice.page, "E2E meet here", true);
  await expect(pins(bob.page).getByText("E2E meet here")).toBeVisible();
  await addPin(alice.page, "E2E secret", false);
  await expect(pins(alice.page).getByText("E2E secret")).toBeVisible();
  await bob.page.waitForTimeout(3000);
  await expect(pins(bob.page).getByText("E2E secret")).toHaveCount(0);

  // Alice stops sharing; her marker disappears for Bob.
  await alice.page.getByRole("switch", { name: "Share my location" }).click();
  await expect(bob.page.getByRole("button", { name: ALICE, exact: true })).toHaveCount(0);

  // Alice closes the room; Bob is told it's gone.
  await alice.page.getByRole("button", { name: "Room options" }).click();
  await alice.page.getByRole("menuitem", { name: "Close room for everyone" }).click();
  await alice.page.getByRole("button", { name: "Close room" }).click();
  await alice.page.waitForURL((url) => url.pathname === "/");
  await expect(bob.page.getByText("This room isn't available")).toBeVisible();

  await alice.context.close();
  await bob.context.close();
});

const MINUTE = 60_000;

/** Puts the page's clock `ms` ahead of the computer's, now and after reloads. */
async function setClockAhead(page: Page, ms: number) {
  const apply = (shift: number) => {
    const w = window as unknown as { RealDate?: DateConstructor };
    const Real = (w.RealDate ??= Date);
    window.Date = class extends Real {
      constructor(...args: unknown[]) {
        super(...((args.length ? args : [Real.now() + shift]) as [number]));
      }
      static now() {
        return Real.now() + shift;
      }
    } as DateConstructor;
  };
  await page.addInitScript(apply, ms);
  await page.evaluate(apply, ms);
}

test("a device with a wrong clock still sees who is live, and its SOS has the right time", async ({ browser }) => {
  const alice = await person(browser, ALICE_AT);
  const bob = await person(browser, BOB_AT);
  await setClockAhead(bob.page, 10 * MINUTE);

  await alice.page.goto("/");
  await enterAsGuest(alice.page, ALICE);
  await alice.page.getByLabel("Room name").fill(`E2E clock ${run}`);
  await alice.page.getByRole("button", { name: "Create room" }).click();
  await alice.page.waitForURL(/\/r\/[A-Z0-9]{8}$/);
  await bob.page.goto(alice.page.url());
  await enterAsGuest(bob.page, BOB);
  await alice.page.getByRole("switch", { name: "Share my location" }).click();
  await expect(members(bob.page).getByText("Live", { exact: true })).toBeVisible();

  // The clock is set while the room is open: noticed within 10 s.
  await setClockAhead(bob.page, 30 * MINUTE);
  await bob.page.waitForTimeout(13_000);
  await expect(members(bob.page).getByText("Live", { exact: true })).toBeVisible();

  await bob.page.getByRole("button", { name: "Send an SOS to the room" }).click();
  await bob.page.getByRole("button", { name: "Send SOS" }).click();
  await expect(alice.page.getByRole("alert").filter({ hasText: BOB })).toContainText(/just now|\d+ s ago/);

  await alice.page.getByRole("button", { name: "Room options" }).click();
  await alice.page.getByRole("menuitem", { name: "Close room for everyone" }).click();
  await alice.page.getByRole("button", { name: "Close room" }).click();
  await alice.page.waitForURL((url) => url.pathname === "/");
  await alice.context.close();
  await bob.context.close();
});

test("API routes refuse signed-out callers", async ({ request }) => {
  const from = { lat: 15.4989, lng: 73.8278 };
  const to = { lat: 15.5439, lng: 73.7553 };
  const directions = await request.post("/api/directions", { data: { from, to, mode: "car" } });
  expect(directions.status()).toBe(401);
  const stops = await request.post("/api/stops", { data: { from, to, mode: "car", category: "coffee", at: "halfway" } });
  expect(stops.status()).toBe(401);
});
