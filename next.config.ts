import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    agentFeedback: true,

    serverActions: {
      bodySizeLimit: "6mb",
    },
  },

  // Disable metadata streaming for all user agents
  htmlLimitedBots: /.*/,

  cacheComponents: true,

  partialPrefetching: true,

  cacheLife: {
    marketplace: {
      stale: 60,
      revalidate: 60,
      expire: 3600,
    },
  },

  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },

  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
        port: "",
        pathname: "/sfhuxj29/image/upload/**",
      },
    ],
  },

  // Permanent URL redirects
  async redirects() {
    return [
      {
        source: "/shop/:id",
        destination: "/products/:id",
        permanent: true,
      },
      {
        source: "/old-help/:path*",
        destination: "/help/:path*",
        permanent: true,
      },
    ];
  },

  // Short vendor storefront URLs
  async rewrites() {
    return [
      {
        source: "/s/:slug",
        destination: "/vendors/:slug",
      },
    ];
  },

  // Disable unnecessary framework identification
  poweredByHeader: false,

  // Security response headers
  async headers() {
    return [
      {
        source: "/:path*",

        headers: [
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value:
              "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Content-Security-Policy",
            value:
              "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'",
          },
        ],
      },
    ];
  },
};

export default nextConfig;