import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin, verifySameOriginRequest } from "@/lib/auth";
import { articleSchema } from "@/lib/validators";
import { sanitizeRichText } from "@/lib/sanitize";
import { estimateReadingTime, slugify } from "@/lib/utils";

async function uniqueArticleSlug(base, excludeId) {
  let candidate = slugify(base) || `article-${Date.now()}`;
  let suffix = 1;
  while (true) {
    const existing = await prisma.article.findUnique({ where: { slug: candidate } });
    if (!existing || existing.id === excludeId) return candidate;
    candidate = `${slugify(base)}-${suffix++}`;
  }
}

export async function PATCH(req, { params }) {
  try {
    await requireAdmin();
    if (!(await verifySameOriginRequest())) {
      return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
    }

    const { id } = await params;
    const existing = await prisma.article.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Article not found" }, { status: 404 });
    }

    const body = await req.json();

    // Quick publish/unpublish toggle support
    if (typeof body.isPublished === "boolean" && Object.keys(body).length === 1) {
      const updated = await prisma.article.update({
        where: { id },
        data: {
          isPublished: body.isPublished,
          publishedAt: body.isPublished ? existing.publishedAt || new Date() : null,
        },
        include: { category: true, featuredImage: true },
      });
      revalidatePath("/");
      revalidatePath("/insights");
      revalidatePath(`/insights/${updated.slug}`);
      return NextResponse.json({ article: updated });
    }

    const parsed = articleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid article update" },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const cleanContent = sanitizeRichText(data.content);
    const slug = await uniqueArticleSlug(data.slug || data.title, id);
    const readingTimeMinutes = estimateReadingTime(cleanContent);
    const publishedAt = data.isPublished
      ? data.publishedAt
        ? new Date(data.publishedAt)
        : existing.publishedAt || new Date()
      : null;

    const updated = await prisma.article.update({
      where: { id },
      data: {
        title: data.title,
        slug,
        excerpt: data.excerpt,
        content: cleanContent,
        articleType: data.articleType,
        featuredImageId: data.featuredImageId || null,
        videoUrl: data.videoUrl || null,
        categoryId: data.categoryId,
        authorId: data.authorId || null,
        practiceAreaId: data.practiceAreaId || null,
        isPublished: data.isPublished,
        isFeatured: data.isFeatured,
        publishedAt,
        readingTimeMinutes,
        seoTitle: data.seoTitle || null,
        seoDescription: data.seoDescription || null,
      },
      include: { category: true, featuredImage: true },
    });

    revalidatePath("/");
    revalidatePath("/insights");
    revalidatePath(`/insights/${existing.slug}`);
    revalidatePath(`/insights/${updated.slug}`);

    return NextResponse.json({ article: updated });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to update article" }, { status: 500 });
  }
}

export async function DELETE(_req, { params }) {
  try {
    await requireAdmin();
    if (!(await verifySameOriginRequest())) {
      return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
    }

    const { id } = await params;
    const existing = await prisma.article.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Article not found" }, { status: 404 });
    }

    await prisma.article.delete({ where: { id } });

    revalidatePath("/");
    revalidatePath("/insights");
    revalidatePath(`/insights/${existing.slug}`);

    return NextResponse.json({ success: true });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to delete article" }, { status: 500 });
  }
}
