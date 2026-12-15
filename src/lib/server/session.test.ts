import { beforeEach, describe, expect, it, vi } from "vitest";

const request = vi.hoisted(() => ({ headers: new Headers() }));
const cookieClient = vi.hoisted(() => ({ auth: { getClaims: vi.fn() } }));
const tokenClient = vi.hoisted(() => ({ auth: { getClaims: vi.fn() } }));
const createClient = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => request.headers }));
vi.mock("@/lib/supabase/env", () => ({
  isSupabaseConfigured: true,
  getSupabaseEnv: () => ({ url: "https://db.example", key: "public-key" }),
}));
vi.mock("@/lib/supabase/server", () => ({ getSupabaseServerClient: async () => cookieClient }));
vi.mock("@supabase/supabase-js", () => ({ createClient }));

import { getServerSession } from "./session";

const claims = (sub: string) => ({ data: { claims: { sub } }, error: null });
const refused = { data: null, error: new Error("Invalid JWT signature") };

beforeEach(() => {
  request.headers = new Headers();
  cookieClient.auth.getClaims.mockReset().mockResolvedValue(refused);
  tokenClient.auth.getClaims.mockReset().mockResolvedValue(refused);
  createClient.mockReset().mockReturnValue(tokenClient);
});

describe("getServerSession", () => {
  it("uses the website's cookies", async () => {
    cookieClient.auth.getClaims.mockResolvedValue(claims("web-user"));
    expect(await getServerSession()).toEqual({ userId: "web-user", supabase: cookieClient });
    expect(createClient).not.toHaveBeenCalled();
  });

  it("verifies the app's token and acts as that person", async () => {
    request.headers = new Headers({ Authorization: "Bearer app-token" });
    tokenClient.auth.getClaims.mockResolvedValue(claims("app-user"));
    expect(await getServerSession()).toEqual({ userId: "app-user", supabase: tokenClient });
    expect(tokenClient.auth.getClaims).toHaveBeenCalledWith("app-token");
    expect(createClient.mock.calls[0][2].global.headers.Authorization).toBe("Bearer app-token");
  });

  it("refuses a bad token, even next to good cookies", async () => {
    request.headers = new Headers({ Authorization: "Bearer forged" });
    cookieClient.auth.getClaims.mockResolvedValue(claims("web-user"));
    expect(await getServerSession()).toBeNull();
  });

  it("refuses a request with neither", async () => {
    expect(await getServerSession()).toBeNull();
  });
});
