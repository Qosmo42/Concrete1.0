import type { MetadataRoute } from "next";
import { INDEX, SITE } from "@/lib/seo";
export default function robots(): MetadataRoute.Robots {
  return INDEX ? { rules: { userAgent: "*", allow: "/", disallow: ["/*/order/", "/*/sheet/", "/nl/afrekenen", "/en/checkout"] }, sitemap: `${SITE}/sitemap.xml` } : { rules: { userAgent: "*", disallow: "/" } };
}
