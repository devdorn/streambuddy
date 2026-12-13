import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Streambuddy",
    short_name: "Streambuddy",
    description: "Netflix, Disney+, Prime Video and Apple TV in one catalog.",
    start_url: "/",
    display: "standalone",
    background_color: "#141a2a",
    theme_color: "#141a2a",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
