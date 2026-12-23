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

export async function GET() {
  try {
    await requireAdmin();
    const articles = await prisma.article.findMany({
      orderBy: [{ updatedAt: "desc" }],
      include: {
        category: true,
        featuredImage: true,
        author: { select: { id: true, fullName: true } },
        practiceArea: { select: { id: true, name: true } },
      },
    });
    return NextResponse.json({ articles });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to load articles" }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    await requireAdmin();
    if (!(await verifySameOriginRequest())) {
      return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
    }

    const body = await req.json();
    const parsed = articleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid article payload" },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const cleanContent = sanitizeRichText(data.content);
    const slug = await uniqueArticleSlug(data.slug || data.title);
    const readingTimeMinutes = estimateReadingTime(cleanContent);
    const publishedAt = data.isPublished
      ? data.publishedAt
        ? new Date(data.publishedAt)
        : new Date()
      : null;

    const article = await prisma.article.create({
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
    revalidatePath(`/insights/${article.slug}`);

    return NextResponse.json({ article }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to create article" }, { status: 500 });
  }
}
