import type { Metadata } from "next";
import { getCurrentLocale } from "@/lib/i18n-server";
import { generatePageSeo } from "@/lib/seo";
import { MemberDashboardClient } from "./member-client";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getCurrentLocale();
  return generatePageSeo({
    title: "Dashboard Member & Direktori Anggota",
    description:
      "Kelola profil, status langganan, konten tersimpan, serta lihat direktori anggota aktif LingkarKarya Club.",
    locale,
    pathname: "/member",
  });
}

export default function MemberPage() {
  return <MemberDashboardClient />;
}
