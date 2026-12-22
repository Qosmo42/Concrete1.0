import type { MetadataRoute } from "next";
import { seoConfig } from "@/lib/seo";
import { contentsData, forumData } from "@/lib/membership";

const staticRoutes = [
  "",
  "/langganan",
  "/login",
  "/member",
  "/konten",
  "/forum",
];

export default function sitemap(): MetadataRoute.Sitemap {
  const staticEntries: MetadataRoute.Sitemap = staticRoutes.map((route) => ({
    url: `${seoConfig.siteUrl}${route}`,
    lastModified: new Date(),
    changeFrequency: route === "" || route === "/forum" ? "daily" : "weekly",
    priority: route === "" ? 1 : 0.8,
  }));

  const contentEntries: MetadataRoute.Sitemap = contentsData.map((item) => ({
    url: `${seoConfig.siteUrl}/konten/${item.slug}`,
    lastModified: new Date(item.publishedAt),
    changeFrequency: "monthly",
    priority: 0.7,
  }));

  const threadEntries: MetadataRoute.Sitemap = forumData.threads.map(
    (thread) => ({
      url: `${seoConfig.siteUrl}/forum/${thread.id}`,
      lastModified: new Date(thread.createdAt),
      changeFrequency: "weekly",
      priority: 0.6,
    })
  );

  return [...staticEntries, ...contentEntries, ...threadEntries];
}
