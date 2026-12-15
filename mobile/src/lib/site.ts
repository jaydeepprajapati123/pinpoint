import Constants from "expo-constants";

/** The website's address (app.json → extra.siteUrl): invite and email links point there. */
export function getSiteUrl(): string {
  const url: unknown = Constants.expoConfig?.extra?.siteUrl;
  if (typeof url !== "string") throw new Error("Set extra.siteUrl in app.json.");
  return url;
}
