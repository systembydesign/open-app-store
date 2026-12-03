import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Open App Store",
    short_name: "Open Store",
    description:
      "An open-source editorial app store cataloging Progressive Web Apps and cross-platform software.",
    start_url: "/",
    display: "standalone",
    background_color: "#f8f8f6",
    theme_color: "#111214",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
