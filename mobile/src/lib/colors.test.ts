import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { THEME } from "./colors";

it("matches global.css", () => {
  const css = readFileSync(new URL("../../global.css", import.meta.url), "utf8");
  const [light, dark] = css.split("@media (prefers-color-scheme: dark)");
  for (const [theme, block] of [["light", light], ["dark", dark]] as const) {
    for (const [name, value] of Object.entries(THEME[theme])) {
      const channels = block.match(new RegExp(`--${name}: ([\\d ]+);`))?.[1];
      expect(value, `${theme} ${name}`).toBe(`rgb(${channels})`);
    }
  }
});
