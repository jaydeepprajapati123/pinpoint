import { expect, test, type Browser, type Page } from "@playwright/test";

// Around Panaji, Goa: Alice and Bob start ~650 m apart, Carol is ~4.5 km east of them.
const ALICE_AT = { latitude: 15.4989, longitude: 73.8278 };
const BOB_AT = { latitude: 15.4952, longitude: 73.8231 };
const CAROL_AT = { latitude: 15.501, longitude: 73.87 };
const run = Date.now().toString(36).slice(-5);
const ALICE = `E2E Alice ${run}`;
const BOB = `E2E Bob ${run}`;
const CAROL = `E2E Carol ${run}`;

// Place search runs on busy public servers, so its answer is canned; everything else is real.
const PLACES = {
  center: { lat: 15.48, lng: 73.83 },
  radiusM: 5000,
  places: [
    { name: "E2E Beach Café", lat: 15.4593, lng: 73.8136 },
    { name: "E2E Hill Café", lat: 15.4726, lng: 73.8463 },
    { name: "E2E River Café", lat: 15.4867, lng: 73.8494 },
  ].map((p, i) => ({ ...p, id: `e2e-${i}`, address: null, detail: "cafe", maxM: 5000, distancesM: [4000, 4000, 5000] })),
};

async function person(browser: Browser, at: { latitude: number; longitude: number }) {
  const context = await browser.newContext({ geolocation: at, permissions: ["geolocation"] });
  const page = await context.newPage();
  await page.route("**/api/meet", (route) => route.fulfill({ json: PLACES }));
  return { context, page };
}

/** Signs in as a guest, from the home page or an invite link. */
async function enter(page: Page, url: string, name: string) {
  await page.goto(url);
  await page.getByRole("button", { name: /^(Continue|Join) as guest$/ }).click();
  await page.getByLabel("Your name").fill(name);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
}

async function share(page: Page) {
  const toggle = page.getByRole("switch", { name: "Share my location" });
  await toggle.click();
  await expect(toggle).toBeChecked();
}

const popup = (page: Page) => page.getByRole("dialog", { name: "Where shall we meet up?" });
const plan = (page: Page) => page.locator('section[aria-labelledby="meetup-heading"]');

test("meetup: ask, everyone votes in a popup, then everyone's way there with a shared trip", async ({ browser }) => {
  const alice = await person(browser, ALICE_AT);
  const bob = await person(browser, BOB_AT);
  const carol = await person(browser, CAROL_AT);
  const everyone = [alice.page, bob.page, carol.page];

  await enter(alice.page, "/", ALICE);
  await alice.page.getByLabel("Room name").fill(`E2E meetup ${run}`);
  await alice.page.getByRole("button", { name: "Create room" }).click();
  await alice.page.waitForURL(/\/r\/[A-Z0-9]{8}$/);
  await enter(bob.page, alice.page.url(), BOB);
  await enter(carol.page, alice.page.url(), CAROL);

  try {
    for (const page of everyone) await share(page);
    await expect(bob.page.getByText("3 live on the map")).toBeVisible();

    // Bob, who doesn't own the room, asks. The popup opens for everyone.
    await bob.page.getByRole("button", { name: "Café", exact: true }).click();
    await bob.page.getByRole("button", { name: "Ask everyone to vote on these" }).click();
    for (const page of everyone) await expect(popup(page).getByText("E2E Beach Café")).toBeVisible();
    await expect(popup(alice.page)).toContainText(`${BOB} suggested these places. 0 of 3 voted.`);
    // Only whoever asked and the room owner can end the vote.
    await expect(popup(carol.page).getByRole("button", { name: "End vote" })).toHaveCount(0);

    // Carol postpones, then comes back through the banner.
    await popup(carol.page).getByRole("button", { name: "Vote later" }).click();
    await expect(popup(carol.page)).toBeHidden();
    await carol.page.getByRole("button", { name: "Open vote" }).click();

    // Votes show up live; once all three are in, the vote ends by itself.
    await popup(carol.page).getByRole("button", { name: /^Vote for E2E River Café/ }).click();
    await expect(popup(alice.page)).toContainText("1 of 3 voted");
    await popup(alice.page).getByRole("button", { name: /^Vote for E2E Beach Café/ }).click();
    await popup(bob.page).getByRole("button", { name: /^Vote for E2E Beach Café/ }).click();

    for (const page of everyone) {
      await expect(popup(page)).toBeHidden();
      await expect(plan(page).getByRole("heading", { name: "Meeting at E2E Beach Café" })).toBeVisible();
      // Alice and Bob go together, Carol on her own.
      const trips = plan(page).getByRole("list", { name: "Everyone's trip" }).getByRole("listitem");
      await expect(trips).toHaveCount(2);
      await expect(trips.first()).toContainText("Go together");
      await expect(trips.last()).not.toContainText("Go together");
      // The places that lost are gone from the map.
      await expect(page.getByRole("button", { name: "Pin: E2E Beach Café" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Pin: E2E River Café" })).toHaveCount(0);
    }

    // Whoever sets off first gets directions that pick the other one up.
    const first = (await plan(alice.page).getByText("You set off first").count()) > 0 ? alice.page : bob.page;
    await plan(first).getByRole("button", { name: /^Directions via/ }).click();
    await expect(first.getByRole("list", { name: "Stops on the way" })).toContainText("Pick up");
    await first.getByRole("button", { name: "Close directions" }).click();

    // Ending it removes the plan for everyone.
    await plan(bob.page).getByRole("button", { name: "End" }).click();
    for (const page of everyone) await expect(plan(page)).toHaveCount(0);
  } finally {
    await alice.page.getByRole("button", { name: "Room options" }).click();
    await alice.page.getByRole("menuitem", { name: "Close room for everyone" }).click();
    await alice.page.getByRole("button", { name: "Close room" }).click();
    await alice.page.waitForURL((url) => url.pathname === "/");
    for (const p of [alice, bob, carol]) await p.context.close();
  }
});
