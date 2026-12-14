import { getPlatform } from "./platform";

/** Posts JSON to one of the website's API routes. The phone app needs the full address. */
export function postToApi(path: string, body: unknown, signal?: AbortSignal): Promise<Response> {
  return fetch(new URL(path, getPlatform().getSiteUrl()), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
}

/** True when a request was cancelled on purpose. (React Native may not have `DOMException`.) */
export function isAbortError(err: unknown): boolean {
  return typeof err === "object" && err !== null && "name" in err && err.name === "AbortError";
}
