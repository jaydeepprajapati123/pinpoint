import { expect, it } from "vitest";
import { qrPath } from "./qr";

it("draws the code with its three corner squares", () => {
  const { size, path } = qrPath("https://pinpoint-group.vercel.app/r/ABCD2345");
  const dark = (x: number, y: number) => path.includes(`M${x} ${y}h1v1h-1z`);
  for (const [x, y] of [[0, 0], [size - 7, 0], [0, size - 7]]) {
    expect(dark(x, y)).toBe(true);
    expect(dark(x + 1, y + 1)).toBe(false);
    expect(dark(x + 3, y + 3)).toBe(true);
  }
  // The fourth corner has none, which is how scanners tell which way up it is.
  expect(dark(size - 7, size - 7) && dark(size - 4, size - 4) && !dark(size - 6, size - 6)).toBe(false);
});
