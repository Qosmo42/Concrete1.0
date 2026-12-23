import React from "react";
import { redirect } from "next/navigation";
import { getCurrentAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { AdminShell } from "@/components/admin/AdminShell";
import { VideosManager } from "@/components/admin/VideosManager";

export const dynamic = "force-dynamic";

export default async function AdminVideosPage() {
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/admin/login");

  const [videos, categories] = await Promise.all([
    prisma.article.findMany({
      where: {
        OR: [{ articleType: "VIDEO_INSIGHT" }, { videoUrl: { not: null } }],
      },
      orderBy: { updatedAt: "desc" },
      include: { featuredImage: true },
    }),
    prisma.articleCategory.findMany({ orderBy: { displayOrder: "asc" } }),
  ]);

  const videoCategory =
    categories.find((c) => c.slug === "insight-videos") || categories[0];

  const mapped = videos.map((v) => ({
    id: v.id,
    title: v.title,
    slug: v.slug,
    excerpt: v.excerpt,
    content: v.content,
    videoUrl: v.videoUrl || "",
    featuredImageId: v.featuredImageId,
    featuredImageUrl: v.featuredImage?.url ?? null,
    categoryId: v.categoryId,
    isPublished: v.isPublished,
    publishedAt: v.publishedAt ? v.publishedAt.toISOString() : null,
  }));

  return (
    <AdminShell adminName={admin.name} adminEmail={admin.email}>
      <VideosManager
        initialVideos={mapped}
        defaultCategoryId={videoCategory?.id || ""}
      />
    </AdminShell>
  );
}
