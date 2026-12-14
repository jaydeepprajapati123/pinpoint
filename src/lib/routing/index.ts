import "server-only";
import { createOrsProvider } from "./ors";
import { createOsrmProvider, FOSSGIS_OSRM_URL } from "./osrm";
import type { RoutingProvider } from "@pinpoint/core/routing/types";

let provider: RoutingProvider | undefined;

/**
 * Picks the routing provider from server env vars:
 *   ORS_API_KEY        → OpenRouteService (recommended for production)
 *   OSRM_URL           → your own OSRM server
 *   neither            → the FOSSGIS OSRM servers (fair-use, fine for development)
 */
export function getRoutingProvider(): RoutingProvider {
  if (!provider) {
    const orsKey = process.env.ORS_API_KEY;
    provider = orsKey
      ? createOrsProvider(orsKey)
      : createOsrmProvider(process.env.OSRM_URL || FOSSGIS_OSRM_URL);
  }
  return provider;
}
