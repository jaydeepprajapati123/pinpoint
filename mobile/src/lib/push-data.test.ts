import { describe, expect, it } from "vitest";
import { pushPath, readPush } from "./push-data";

const data = { type: "chat", roomId: "r1", code: "GHJK2345" };

describe("readPush", () => {
  it("reads our notifications, in either format", () => {
    expect(readPush({ request: { content: { data } } })).toEqual(data);
    const trigger = { type: "push", remoteMessage: { data: { body: JSON.stringify(data) } } };
    expect(readPush({ request: { content: { data: null }, trigger } })).toEqual(data);
  });

  it("ignores anything else, so a forged one can't open another screen", () => {
    expect(readPush({ request: { content: {} } })).toBeNull();
    expect(readPush({ request: { content: { data: { ...data, code: "../account" } } } })).toBeNull();
    expect(readPush({ request: { content: { data: { ...data, type: "promo" } } } })).toBeNull();
    expect(readPush({ request: { content: {}, trigger: { remoteMessage: { data: { body: "{oops" } } } } })).toBeNull();
  });
});

it("opens the chat for a message and the map for the rest", () => {
  expect(pushPath({ type: "chat", roomId: "r1", code: "GHJK2345" })).toBe("/r/GHJK2345?open=chat");
  expect(pushPath({ type: "sos", roomId: "r1", code: "GHJK2345" })).toBe("/r/GHJK2345");
});
