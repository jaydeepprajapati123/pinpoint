import { describe, expect, it } from "vitest";
import { summarizeReactions, type Reaction } from "./reactions";

describe("summarizeReactions", () => {
  it("counts per pin and emoji, marks yours, in a fixed order", () => {
    const rs: Reaction[] = [
      { pin_id: "p", user_id: "me", emoji: "🎉" },
      { pin_id: "p", user_id: "a", emoji: "👍" },
      { pin_id: "p", user_id: "me", emoji: "👍" },
      { pin_id: "q", user_id: "a", emoji: "❤️" },
    ];
    const s = summarizeReactions(rs, "me", (id) => id.toUpperCase());
    expect(s.get("p")).toEqual([
      { emoji: "👍", count: 2, mine: true, names: ["A", "You"] },
      { emoji: "🎉", count: 1, mine: true, names: ["You"] },
    ]);
    expect(s.get("q")).toEqual([{ emoji: "❤️", count: 1, mine: false, names: ["A"] }]);
  });
});
