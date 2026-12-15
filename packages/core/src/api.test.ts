import { afterEach, describe, expect, it, vi } from "vitest";
import { postToApi } from "./api";
import { setPlatform } from "./platform";

const platform = {
  isSupabaseConfigured: true,
  getSupabase: () => {
    throw new Error("not needed here");
  },
  getSiteUrl: () => "https://site.example",
};

afterEach(() => vi.unstubAllGlobals());

async function headersSent(getAccessToken?: () => Promise<string | null>) {
  const fetched = vi.fn().mockResolvedValue(new Response("{}"));
  vi.stubGlobal("fetch", fetched);
  setPlatform({ ...platform, getAccessToken });
  await postToApi("/api/directions", {});
  const [url, init] = fetched.mock.calls[0];
  expect(String(url)).toBe("https://site.example/api/directions");
  return init.headers as Record<string, string>;
}

describe("postToApi", () => {
  it("sends the app's token", async () => {
    expect((await headersSent(async () => "abc")).Authorization).toBe("Bearer abc");
  });

  it("sends no token from the website, or when signed out", async () => {
    expect(await headersSent()).not.toHaveProperty("Authorization");
    expect(await headersSent(async () => null)).not.toHaveProperty("Authorization");
  });
});
