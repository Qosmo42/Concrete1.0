import type { MetadataRoute } from "next";
import { SITE_URL } from "./site";

// The list of pages search engines should index (this site has one page).
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: SITE_URL, changeFrequency: "monthly", priority: 1 }];
}
