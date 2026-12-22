import type { MetadataRoute } from "next";
import { SITE_URL } from "./site";

// Tells search engines they may read the whole site, and where the sitemap is.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
