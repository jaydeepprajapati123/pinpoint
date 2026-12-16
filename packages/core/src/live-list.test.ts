import { describe, expect, it } from "vitest";
import { createLiveList } from "./live-list";

const setup = () => {
  let state: string[] = [];
  const list = createLiveList<string[]>((change) => {
    state = change(state);
  });
  const answers: ((rows: string[]) => void)[] = [];
  const load = () => list.load(() => new Promise((resolve) => answers.push(resolve))).then((rows) => (state = rows));
  return { list, load, answers, get: () => state };
};
const add = (item: string) => (prev: string[]) => [...prev.filter((x) => x !== item), item];
const remove = (item: string) => (prev: string[]) => prev.filter((x) => x !== item);

describe("createLiveList", () => {
  it("keeps what was added and removed while loading", async () => {
    const { list, load, answers, get } = setup();
    const done = load();
    list.change(add("new"));
    list.change(remove("gone"));
    expect(get()).toEqual(["new"]);
    answers[0](["old", "gone"]);
    await done;
    expect(get()).toEqual(["old", "new"]);
  });

  it("keeps it for every load that was running, and only for those", async () => {
    const { list, load, answers, get } = setup();
    const both = [load(), load()];
    list.change(add("new"));
    answers[1]([]);
    answers[0]([]);
    await Promise.all(both);
    expect(get()).toEqual(["new"]);

    // Removed while we were disconnected: the next answer counts.
    const later = load();
    answers[2]([]);
    await later;
    expect(get()).toEqual([]);
  });
});
