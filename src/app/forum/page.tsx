import type { Metadata } from "next";
import { getCurrentLocale } from "@/lib/i18n-server";
import { generatePageSeo } from "@/lib/seo";
import { ForumClient } from "./forum-client";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getCurrentLocale();
  return generatePageSeo({
    title: "Forum Diskusi Komunitas",
    description:
      "Ruang diskusi interaktif antar anggota LingkarKarya Club lintas topik monetisasi, retensi, dan bedah karya.",
    locale,
    pathname: "/forum",
  });
}

export default function ForumPage() {
  return <ForumClient />;
}
