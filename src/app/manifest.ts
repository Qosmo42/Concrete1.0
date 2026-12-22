import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "LingkarKarya Club",
    short_name: "LingkarKarya",
    description:
      "Komunitas dan forum eksklusif bagi pelaku usaha kreatif, founder indie, dan kreator digital Indonesia.",
    start_url: "/",
    display: "standalone",
    background_color: "#faf9fc",
    theme_color: "#6d28d9",
    icons: [
      {
        src: "/icon-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icon-192x192.svg",
        sizes: "192x192",
        type: "image/svg+xml",
      },
      {
        src: "/icon-512x512.svg",
        sizes: "512x512",
        type: "image/svg+xml",
      },
    ],
  };
}
