import { getPlatform } from "./platform";

/**
 * Posts JSON to one of the website's API routes. The phone app needs the full address and says who it
 * is with a token; the website relies on its cookies.
 */
export async function postToApi(path: string, body: unknown, signal?: AbortSignal): Promise<Response> {
  const { getSiteUrl, getAccessToken } = getPlatform();
  const token = await getAccessToken?.();
  return fetch(new URL(path, getSiteUrl()), {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify(body),
    signal,
  });
}

/** True when a request was cancelled on purpose. (React Native may not have `DOMException`.) */
export function isAbortError(err: unknown): boolean {
  return typeof err === "object" && err !== null && "name" in err && err.name === "AbortError";
}
