import { expect, it } from "vitest";
import { newStats, recordSent } from "./share-stats";

it("tracks the longest silence and how often roommates saw this person go stale", () => {
  let s = newStats(0, 0.9);
  s = recordSent(s, 2_000, false);
  s = recordSent(s, 17_000, true);
  s = recordSent(s, 77_000, true);
  expect(s).toMatchObject({ sent: 3, sentInBackground: 2, longestGapMs: 60_000, gapsOverLive: 1 });
});
