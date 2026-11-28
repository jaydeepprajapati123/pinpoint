import { describe, expect, it } from "vitest";
import { tallyPoll, type Poll } from "./polls";

const poll: Poll = {
  id: "p",
  owner_id: "a",
  question: "Dinner?",
  pin_ids: ["x", "y", "z"],
  is_closed: false,
  created_at: "2026-11-28T00:00:00Z",
  votes: [
    { poll_id: "p", user_id: "me", pin_id: "y" },
    { poll_id: "p", user_id: "a", pin_id: "y" },
    { poll_id: "p", user_id: "b", pin_id: "x" },
  ],
};

describe("tallyPoll", () => {
  it("counts votes, marks yours and the leader, and drops deleted pins", () => {
    const t = tallyPoll(poll, "me", new Set(["x", "y"]));
    expect(t).toEqual([
      { pinId: "x", votes: 1, voters: ["b"], mine: false, leading: false },
      { pinId: "y", votes: 2, voters: ["me", "a"], mine: true, leading: true },
    ]);
  });

  it("has no leader before anyone votes", () => {
    const t = tallyPoll({ ...poll, votes: [] }, "me", new Set(["x", "y", "z"]));
    expect(t.every((o) => !o.leading && o.votes === 0)).toBe(true);
  });
});
