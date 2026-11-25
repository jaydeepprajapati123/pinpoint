import type { NextConfig } from "next";

/**
 * Baseline security headers. A Content-Security-Policy is left out on purpose for now: the app needs
 * inline Next.js scripts, blob: workers (MapLibre, Realtime), tile/style hosts and Supabase wss, so a
 * useful CSP needs nonces (which turn off static rendering) — revisit before handling sensitive data.
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  // Only this site may ask for location; no camera, mic or payment APIs.
  { key: "Permissions-Policy", value: "geolocation=(self), camera=(), microphone=(), payment=(), usb=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
