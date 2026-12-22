import type { NextConfig } from "next";
const old: [string, string][] = [["/index.html", "/nl"], ["/product.html", "/nl/product/pro-fight-gloves"], ["/product", "/nl/product/pro-fight-gloves"], ["/tracksuit.html", "/nl/product/the-tracksuit"], ["/tracksuit", "/nl/product/the-tracksuit"], ["/varsity.html", "/nl/product/mountain-varsity"], ["/varsity", "/nl/product/mountain-varsity"], ["/tee.html", "/nl/product/waoam-tee"], ["/tee", "/nl/product/waoam-tee"], ["/limited.html", "/nl/limited-editions"], ["/limited", "/nl/limited-editions"], ["/custom.html", "/nl/custom-lab"], ["/custom", "/nl/custom-lab"]];
const config: NextConfig = {
  poweredByHeader: false,
  async redirects() { return [{ source: "/", destination: "/nl", permanent: false }, ...old.map(([source, destination]) => ({ source, destination, permanent: true }))]; },
  async headers() {
    return [
      { source: "/(.*)", headers: [{ key: "X-Content-Type-Options", value: "nosniff" }, { key: "X-Frame-Options", value: "DENY" }, { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" }, { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" }] },
      { source: "/(models|img|flags)/(.*)", headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" }] },
    ];
  },
};
export default config;
