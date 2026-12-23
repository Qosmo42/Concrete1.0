import React from "react";
import { redirect } from "next/navigation";
import { getCurrentAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { AdminShell } from "@/components/admin/AdminShell";
import { ArticlesManager } from "@/components/admin/ArticlesManager";

export const dynamic = "force-dynamic";

export default async function AdminArticlesPage() {
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/admin/login");

  const [articles, categories, lawyers, practiceAreas] = await Promise.all([
    prisma.article.findMany({
      orderBy: { updatedAt: "desc" },
      include: { category: true, featuredImage: true },
    }),
    prisma.articleCategory.findMany({ orderBy: { displayOrder: "asc" } }),
    prisma.lawyer.findMany({
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true },
    }),
    prisma.practiceArea.findMany({
      orderBy: { displayOrder: "asc" },
      select: { id: true, name: true },
    }),
  ]);

  const mapped = articles.map((a) => ({
    id: a.id,
    title: a.title,
    slug: a.slug,
    excerpt: a.excerpt,
    content: a.content,
    articleType: a.articleType,
    featuredImageId: a.featuredImageId,
    featuredImageUrl: a.featuredImage?.url ?? null,
    videoUrl: a.videoUrl,
    categoryId: a.categoryId,
    categoryName: a.category.name,
    authorId: a.authorId,
    practiceAreaId: a.practiceAreaId,
    isPublished: a.isPublished,
    isFeatured: a.isFeatured,
    publishedAt: a.publishedAt ? a.publishedAt.toISOString() : null,
    seoTitle: a.seoTitle,
    seoDescription: a.seoDescription,
  }));

  return (
    <AdminShell adminName={admin.name} adminEmail={admin.email}>
      <ArticlesManager
        initialArticles={mapped}
        categories={categories.map((c) => ({ id: c.id, name: c.name }))}
        lawyers={lawyers}
        practiceAreas={practiceAreas}
      />
    </AdminShell>
  );
}
