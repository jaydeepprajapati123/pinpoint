import type { MetadataRoute } from "next";

/** Lets people install Pinpoint to their home screen (opens full-screen, without browser UI). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Pinpoint",
    short_name: "Pinpoint",
    description: "Share live location with your group, pin places, and find stops along the way.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    categories: ["navigation", "travel", "social"],
    icons: [
      { src: "/icon/192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon/512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
