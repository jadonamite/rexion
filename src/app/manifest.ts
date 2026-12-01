import type { MetadataRoute } from "next";

// Lets a phone add Rexion to its home screen, which iPhones need before they allow notifications.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Rexion",
    short_name: "Rexion",
    description: "Warns poultry farmers the evening before a hot day and gives the house its jobs for tonight.",
    start_url: "/",
    display: "standalone",
    background_color: "#141414",
    theme_color: "#141414",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
