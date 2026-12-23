import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { FileText, Users, Briefcase, Image as ImageIcon, Inbox, ArrowRight } from "lucide-react";
import { getCurrentAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { AdminShell } from "@/components/admin/AdminShell";
import { formatEditorialDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/admin/login");

  const [
    publishedArticles,
    draftArticles,
    totalLawyers,
    totalPracticeAreas,
    totalMedia,
    newInquiries,
    recentArticles,
    recentLawyers,
  ] = await Promise.all([
    prisma.article.count({ where: { isPublished: true } }),
    prisma.article.count({ where: { isPublished: false } }),
    prisma.lawyer.count(),
    prisma.practiceArea.count(),
    prisma.media.count(),
    prisma.contactInquiry.count({ where: { status: "NEW" } }),
    prisma.article.findMany({
      orderBy: { updatedAt: "desc" },
      take: 5,
      include: { category: true },
    }),
    prisma.lawyer.findMany({
      orderBy: { updatedAt: "desc" },
      take: 4,
    }),
  ]);

  const metrics = [
    {
      label: "Published Articles",
      value: publishedArticles,
      href: "/admin/articles",
      icon: FileText,
    },
    {
      label: "Draft Articles",
      value: draftArticles,
      href: "/admin/articles",
      icon: FileText,
    },
    {
      label: "Lawyers",
      value: totalLawyers,
      href: "/admin/lawyers",
      icon: Users,
    },
    {
      label: "Practice Areas",
      value: totalPracticeAreas,
      href: "/admin/practice-areas",
      icon: Briefcase,
    },
    {
      label: "Media Assets",
      value: totalMedia,
      href: "/admin/media",
      icon: ImageIcon,
    },
    {
      label: "New Enquiries",
      value: newInquiries,
      href: "/admin/inquiries",
      icon: Inbox,
    },
  ];

  return (
    <AdminShell adminName={admin.name} adminEmail={admin.email}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#D7E5EE]">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-[#00C2D1] font-semibold">
            Dashboard Overview
          </p>
          <h1 className="mt-1 font-serif text-3xl text-[#001C48]">
            Welcome, {admin.name}
          </h1>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/admin/articles"
            className="px-4 py-2.5 bg-[#9AF4EE] text-[#001C48] text-xs font-semibold hover:bg-[#7CEBE4]"
          >
            + Manage Articles
          </Link>
          <Link
            href="/admin/lawyers"
            className="px-4 py-2.5 bg-[#001C48] text-white text-xs font-semibold hover:bg-[#00337A]"
          >
            + Manage Lawyers
          </Link>
        </div>
      </div>

      {/* Metrics Grid */}
      <div className="mt-8 grid grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
        {metrics.map(({ label, value, href, icon: Icon }) => (
          <Link
            key={label}
            href={href}
            className="bg-white border border-[#D7E5EE] p-5 hover:border-[#00C2D1] transition-colors flex items-start justify-between"
          >
            <div>
              <p className="text-xs uppercase tracking-wider text-[#55637A] font-medium">
                {label}
              </p>
              <p className="mt-2 font-serif text-3xl text-[#001C48]">{value}</p>
            </div>
            <div className="w-9 h-9 bg-[#F1FBFB] text-[#00337A] flex items-center justify-center">
              <Icon className="w-5 h-5" />
            </div>
          </Link>
        ))}
      </div>

      {/* Recent Publications & Updates */}
      <div className="mt-10 grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="bg-white border border-[#D7E5EE] p-6">
          <div className="flex items-center justify-between pb-4 border-b border-[#E5EEF4]">
            <h2 className="font-serif text-xl text-[#001C48]">
              Recent Publications &amp; Drafts
            </h2>
            <Link
              href="/admin/articles"
              className="text-xs font-semibold text-[#00337A] inline-flex items-center gap-1"
            >
              <span>All Articles</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="divide-y divide-[#EDF3F7]">
            {recentArticles.map((art) => (
              <div key={art.id} className="py-3.5 flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-[#001C48]">{art.title}</p>
                  <p className="mt-0.5 text-xs text-[#738296]">
                    {art.category.name} &bull; Updated {formatEditorialDate(art.updatedAt)}
                  </p>
                </div>
                <span
                  className={`shrink-0 px-2.5 py-0.5 text-[11px] font-semibold ${
                    art.isPublished
                      ? "bg-[#E2FBF8] text-[#005B55]"
                      : "bg-amber-50 text-amber-800"
                  }`}
                >
                  {art.isPublished ? "Published" : "Draft"}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-[#D7E5EE] p-6">
          <div className="flex items-center justify-between pb-4 border-b border-[#E5EEF4]">
            <h2 className="font-serif text-xl text-[#001C48]">
              Recent Team Updates
            </h2>
            <Link
              href="/admin/lawyers"
              className="text-xs font-semibold text-[#00337A] inline-flex items-center gap-1"
            >
              <span>Manage People</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {recentLawyers.length === 0 ? (
            <div className="py-8 text-sm text-[#4B5B73]">
              No lawyer profiles have been added yet. Use{" "}
              <Link href="/admin/lawyers" className="text-[#00337A] underline font-semibold">
                Our People Manager
              </Link>{" "}
              to upload real practitioner photographs and biographies.
            </div>
          ) : (
            <div className="divide-y divide-[#EDF3F7]">
              {recentLawyers.map((lawyer) => (
                <div key={lawyer.id} className="py-3.5 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-[#001C48]">{lawyer.fullName}</p>
                    <p className="text-xs text-[#738296]">{lawyer.designation}</p>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 text-[11px] font-semibold ${
                      lawyer.isPublished
                        ? "bg-[#E2FBF8] text-[#005B55]"
                        : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {lawyer.isPublished ? "Visible" : "Hidden"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
