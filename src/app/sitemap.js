import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function sitemap() {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

  const [articles, lawyers, practiceAreas] = await Promise.all([
    prisma.article.findMany({
      where: { isPublished: true },
      select: { slug: true, updatedAt: true },
    }),
    prisma.lawyer.findMany({
      where: { isPublished: true },
      select: { slug: true, updatedAt: true },
    }),
    prisma.practiceArea.findMany({
      where: { isPublished: true },
      select: { slug: true, updatedAt: true },
    }),
  ]);

  const staticRoutes = [
    { url: baseUrl, changeFrequency: "weekly", priority: 1.0 },
    { url: `${baseUrl}/about`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${baseUrl}/practice-areas`, changeFrequency: "monthly", priority: 0.9 },
    { url: `${baseUrl}/people`, changeFrequency: "weekly", priority: 0.85 },
    { url: `${baseUrl}/insights`, changeFrequency: "daily", priority: 0.9 },
    { url: `${baseUrl}/contact`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${baseUrl}/privacy-policy`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${baseUrl}/terms-of-use`, changeFrequency: "yearly", priority: 0.3 },
  ];

  const practiceRoutes = practiceAreas.map((p) => ({
    url: `${baseUrl}/practice-areas/${p.slug}`,
    lastModified: p.updatedAt,
    changeFrequency: "monthly",
    priority: 0.8,
  }));

  const lawyerRoutes = lawyers.map((l) => ({
    url: `${baseUrl}/people/${l.slug}`,
    lastModified: l.updatedAt,
    changeFrequency: "monthly",
    priority: 0.7,
  }));

  const articleRoutes = articles.map((a) => ({
    url: `${baseUrl}/insights/${a.slug}`,
    lastModified: a.updatedAt,
    changeFrequency: "weekly",
    priority: 0.75,
  }));

  return [...staticRoutes, ...practiceRoutes, ...lawyerRoutes, ...articleRoutes];
}
