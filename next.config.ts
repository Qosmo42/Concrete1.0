import type { NextConfig } from "next";

// Layanan peta di lib/basemaps.ts, lib/forest.ts, lib/regions.ts, lib/climate.ts, dan lib/valhalla.ts harus terdaftar di sini agar tidak diblokir browser.
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://tile.openstreetmap.org https://server.arcgisonline.com",
  "connect-src 'self' https://valhalla1.openstreetmap.de https://tiles.globalforestwatch.org https://storage.googleapis.com/wri-public/treecover/ https://nominatim.openstreetmap.org https://ic.imagery1.arcgis.com https://power.larc.nasa.gov",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: contentSecurityPolicy },
        { key: "X-Content-Type-Options", value: "nosniff" },
        // Browser hanya mematuhinya lewat HTTPS, jadi tidak mengganggu localhost.
        { key: "Strict-Transport-Security", value: "max-age=31536000" },
        // Asal alamat tetap dikirim, karena diwajibkan OpenStreetMap.
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    },
  ],
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    localPatterns: [
      { pathname: "/api/photo/*", search: "" },
      { pathname: "/field-notes/*", search: "" },
    ],
  },
};

export default nextConfig;
