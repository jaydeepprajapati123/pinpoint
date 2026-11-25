/** Options for live tracking: GPS where available, accept a cached fix up to 5 s old. */
export const WATCH_OPTIONS: PositionOptions = { enableHighAccuracy: true, maximumAge: 5_000, timeout: 30_000 };

const PERMISSION_DENIED = 1;

/** True for a GeolocationPositionError (numeric code), as opposed to a Supabase error (string code). */
export function isGeolocationError(error: unknown): error is GeolocationPositionError {
  return typeof error === "object" && error !== null && "code" in error && typeof error.code === "number";
}

export function isPermissionDenied(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === PERMISSION_DENIED;
}

/** Why location can't be used in this browser at all, or null if it can. */
export function geolocationUnavailableReason(): string | null {
  if (typeof window === "undefined") return null;
  if (!window.isSecureContext) {
    return "Location only works over HTTPS. Open the app from an https:// address (localhost is fine for testing).";
  }
  if (!("geolocation" in navigator)) return "This browser doesn't support location.";
  return null;
}

export function getCurrentPosition(options: PositionOptions = WATCH_OPTIONS): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, options));
}

/** Readable message for a GeolocationPositionError. */
export function geolocationErrorMessage(error: unknown): string {
  if (isPermissionDenied(error)) {
    return "Location access is blocked. Allow it for this site in your browser settings, then try again.";
  }
  const code = typeof error === "object" && error !== null && "code" in error ? error.code : null;
  if (code === 3) return "Finding your location took too long. Try again, ideally outdoors or near a window.";
  return "Couldn't get your location. Check that location services are on for this device.";
}
