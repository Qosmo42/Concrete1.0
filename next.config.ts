import type { NextConfig } from "next";

/**
 * VH777 - Next.js Configuration
 */
const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  compress: true,
  turbopack: {},
  compiler: {
    removeConsole: process.env.NODE_ENV === "production",
  },
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "vh777.org.pk",
      },
    ],
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 31536000,
    deviceSizes: [640, 750, 828, 1080, 1200, 1920],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 320, 384],
    qualities: [75, 80, 90, 100],
  },

  async redirects() {
    const toDownload = "/download-vh777";
    const toDeposit = "/deposit-money-in-vh777";
    const toWithdraw = "/withdraw-money-from-vh777";
    const toRegister = "/vh777-register";
    const toLogin = "/vh777-login";

    return [
      { source: "/download", destination: toDownload, permanent: true },
      { source: "/register", destination: toRegister, permanent: true },
      { source: "/login", destination: toLogin, permanent: true },
      { source: "/deposit", destination: toDeposit, permanent: true },
      { source: "/withdraw", destination: toWithdraw, permanent: true },

      { source: "/download-gogame", destination: toDownload, permanent: true },
      { source: "/deposit-money-in-gogame", destination: toDeposit, permanent: true },
      { source: "/withdraw-money-from-gogame", destination: toWithdraw, permanent: true },
      { source: "/gogame-for-pc", destination: toDownload, permanent: true },
      { source: "/download-khelo786", destination: toDownload, permanent: true },
      { source: "/deposit-money-in-khelo786", destination: toDeposit, permanent: true },
      { source: "/withdraw-money-from-khelo786", destination: toWithdraw, permanent: true },
      { source: "/khelo786-for-pc", destination: toDownload, permanent: true },
      { source: "/download-pk365", destination: toDownload, permanent: true },
      { source: "/deposit-money-in-pk365", destination: toDeposit, permanent: true },
      { source: "/withdraw-money-from-pk365", destination: toWithdraw, permanent: true },
      { source: "/pk365-for-pc", destination: toDownload, permanent: true },
      { source: "/download-bn55", destination: toDownload, permanent: true },
      { source: "/deposit-money-in-bn55", destination: toDeposit, permanent: true },
      { source: "/withdraw-money-from-bn55", destination: toWithdraw, permanent: true },
      { source: "/bn55-for-pc", destination: toDownload, permanent: true },

      { source: "/blog/how-to-download-install-gogame-apk-pakistan", destination: toDownload, permanent: true },
      { source: "/blog/create-gogame-account-and-login", destination: toRegister, permanent: true },
      { source: "/blog/gogame-deposit-jazzcash-easypaisa-guide", destination: toDeposit, permanent: true },
      { source: "/blog/gogame-withdraw-money-guide", destination: toWithdraw, permanent: true },
      { source: "/blog/gogame-app-review-2026", destination: "/blog/vh777-game-review-2026", permanent: true },
      { source: "/blog/is-gogame-safe-legal-pakistan", destination: "/blog/is-vh777-real-or-fake", permanent: true },
      { source: "/blog/gogame-welcome-bonus-guide", destination: "/blog/vh777-bonus-referral-guide", permanent: true },
      { source: "/blog/how-to-use-gogame-app-pakistan-guide", destination: "/", permanent: true },
    ];
  },

  async rewrites() {
    return [
      {
        source: "/.well-known/:path*",
        destination: "/.well-known/:path*",
      },
      { source: "/sitemap_index.xml", destination: "/sitemap-index.xml" },
    ];
  },

  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-XSS-Protection", value: "1; mode=block" },
          { key: "X-DNS-Prefetch-Control", value: "on" },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
        ],
      },
      {
        source: "/css/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        source: "/favicon.ico",
        headers: [
          { key: "X-Robots-Tag", value: "noindex" },
          {
            key: "Cache-Control",
            value: "public, max-age=86400, must-revalidate",
          },
        ],
      },
      {
        source: "/favicon-16x16.png",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=86400, must-revalidate",
          },
        ],
      },
      {
        source: "/favicon-32x32.png",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=86400, must-revalidate",
          },
        ],
      },
      {
        source: "/apple-touch-icon.png",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=86400, must-revalidate",
          },
        ],
      },
    ];
  },

  webpack: (config, { isServer }) => {
    if (!isServer) {
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
      };
      config.target = ["web", "es2022"];
      config.resolve.alias = {
        ...config.resolve.alias,
        "../build/polyfills/polyfill-module": false,
        "next/dist/build/polyfills/polyfill-module": false,
      };
    }
    return config;
  },

  experimental: {
    optimizeCss: true,
    inlineCss: true,
    scrollRestoration: true,
    optimizePackageImports: ["react-icons"],
  },

  modularizeImports: {
    "react-icons": {
      transform: "react-icons/{{member}}",
    },
  },
};

export default nextConfig;
