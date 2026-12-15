import { describe, expect, it } from "vitest";
import { mergeMessages, MESSAGE_HISTORY, messagesSince, type ChatMessage } from "./chat";

const m = (id: string, at: string): ChatMessage => ({ id, user_id: "u", body: id, created_at: at });

describe("messagesSince", () => {
  const list = [
    m("a", "2026-01-01T00:00:01Z"),
    { ...m("mine", "2026-01-01T00:00:02Z"), user_id: "me" },
    m("b", "2026-01-01T00:00:03Z"),
  ];

  it("counts only newer messages from others", () => {
    expect(messagesSince(list, "2026-01-01T00:00:01Z", "me").map((x) => x.id)).toEqual(["b"]);
    expect(messagesSince(list, "", "me").map((x) => x.id)).toEqual(["a", "b"]);
  });

  it("isn't confused when the last read message was deleted", () => {
    expect(messagesSince(list.slice(2), "2026-01-01T00:00:02Z", "me").map((x) => x.id)).toEqual(["b"]);
  });
});

describe("mergeMessages", () => {
  it("dedupes by id and keeps time order", () => {
    const list = [m("a", "2026-01-01T00:00:01Z"), m("b", "2026-01-01T00:00:03Z")];
    const merged = mergeMessages(list, [m("c", "2026-01-01T00:00:02Z"), m("a", "2026-01-01T00:00:01Z")]);
    expect(merged.map((x) => x.id)).toEqual(["a", "c", "b"]);
  });

  it("keeps only the newest ones", () => {
    const many = Array.from({ length: MESSAGE_HISTORY * 3 }, (_, i) =>
      m(`m${i}`, new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString()),
    );
    const merged = mergeMessages([], many);
    expect(merged).toHaveLength(MESSAGE_HISTORY * 2);
    expect(merged.at(-1)?.id).toBe(`m${MESSAGE_HISTORY * 3 - 1}`);
  });
});
