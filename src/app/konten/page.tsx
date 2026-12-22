import type { Metadata } from "next";
import { getCurrentLocale } from "@/lib/i18n-server";
import { generatePageSeo } from "@/lib/seo";
import { KontenLibraryClient } from "./konten-client";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getCurrentLocale();
  return generatePageSeo({
    title: "Perpustakaan Konten Eksklusif",
    description:
      "Koleksi playbook, rekaman workshop, dan template siap pakai untuk anggota LingkarKarya Club.",
    locale,
    pathname: "/konten",
  });
}

export default function KontenPage() {
  return <KontenLibraryClient />;
}
