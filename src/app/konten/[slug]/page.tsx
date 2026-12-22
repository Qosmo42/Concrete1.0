import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentLocale } from "@/lib/i18n-server";
import { contentsData, getContentBySlug } from "@/lib/membership";
import { generatePageSeo } from "@/lib/seo";
import { KontenDetailClient } from "./konten-detail-client";

interface KontenDetailPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  return contentsData.map((item) => ({ slug: item.slug }));
}

export async function generateMetadata({
  params,
}: KontenDetailPageProps): Promise<Metadata> {
  const { slug } = await params;
  const item = getContentBySlug(slug);
  const locale = await getCurrentLocale();
  if (!item) {
    return generatePageSeo({
      title: "Konten Tidak Ditemukan",
      description: "Materi yang Anda cari tidak tersedia.",
      locale,
      pathname: `/konten/${slug}`,
      noIndex: true,
    });
  }
  return generatePageSeo({
    title: item.title,
    description: item.excerpt,
    locale,
    pathname: `/konten/${item.slug}`,
  });
}

export default async function KontenDetailPage({
  params,
}: KontenDetailPageProps) {
  const { slug } = await params;
  const item = getContentBySlug(slug);
  if (!item) notFound();
  return <KontenDetailClient item={item} />;
}
