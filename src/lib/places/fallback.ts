import type { Place, PlacesProvider } from "@pinpoint/core/places/types";

/**
 * Tries providers in order and returns the first answer with at least `enough` places. If none
 * reaches that, returns the largest answer any of them gave; if all fail, throws the last error.
 */
export function createFallbackPlacesProvider(providers: PlacesProvider[], enough = 3): PlacesProvider {
  return {
    name: providers.map((p) => p.name).join(" / "),
    async search(query, signal) {
      let best: Place[] | null = null;
      let lastError: unknown;
      for (const provider of providers) {
        if (signal.aborted) break;
        try {
          const places = await provider.search(query, signal);
          if (places.length >= enough) return places;
          if (!best || places.length > best.length) best = places;
        } catch (err) {
          lastError = err;
          console.warn(`Places provider ${provider.name} failed:`, err instanceof Error ? err.message : err);
        }
      }
      if (best) return best;
      throw lastError ?? new Error("No places provider answered");
    },
  };
}
