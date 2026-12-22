import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // All images are local files in /public/images (no remote hosts needed).
    // Cache the optimised variants for a year.
    minimumCacheTTL: 31536000,
    qualities: [75],
  },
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
