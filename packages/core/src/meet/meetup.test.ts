import { describe, expect, it } from "vitest";
import type { Poll } from "@pinpoint/core/polls";
import { currentMeetup, MEETUP_MAX_AGE_MS, MEETUP_QUESTION, meetupWinner } from "./meetup";

const NOW = Date.parse("2026-12-15T12:00:00Z");

const poll = (over: Partial<Poll> & { votesFor?: string[] } = {}): Poll => {
  const { votesFor = [], ...rest } = over;
  return {
    id: "m1",
    owner_id: "alice",
    question: MEETUP_QUESTION,
    pin_ids: ["a", "b", "c"],
    is_closed: false,
    created_at: new Date(NOW - 60_000).toISOString(),
    votes: votesFor.map((pin_id, i) => ({ poll_id: "m1", user_id: `u${i}`, pin_id })),
    ...rest,
  };
};

describe("currentMeetup", () => {
  it("picks the newest meetup and ignores ordinary polls", () => {
    const older = poll({ id: "old", created_at: new Date(NOW - 120_000).toISOString() });
    const other = poll({ id: "dinner", question: "Dinner?", created_at: new Date(NOW).toISOString() });
    expect(currentMeetup([other, older, poll()], NOW)?.id).toBe("m1");
    expect(currentMeetup([other], NOW)).toBeNull();
  });

  it("forgets old ones", () => {
    const old = poll({ created_at: new Date(NOW - MEETUP_MAX_AGE_MS - 1).toISOString() });
    expect(currentMeetup([old], NOW)).toBeNull();
  });
});

describe("meetupWinner", () => {
  const all = new Set(["a", "b", "c"]);
  it("is the place with the most votes", () => {
    expect(meetupWinner(poll({ votesFor: ["b", "c", "c"] }), all)).toBe("c");
  });
  it("breaks ties by suggestion order, not by who voted first", () => {
    expect(meetupWinner(poll({ votesFor: ["c", "b"] }), all)).toBe("b");
  });
  it("needs a vote, and a place that still exists", () => {
    expect(meetupWinner(poll(), all)).toBeNull();
    expect(meetupWinner(poll({ votesFor: ["b"] }), new Set(["a"]))).toBeNull();
  });
  it("stays the same after the losing places are removed", () => {
    expect(meetupWinner(poll({ votesFor: ["b", "c", "c"] }), new Set(["c"]))).toBe("c");
  });
});
