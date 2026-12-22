import type { Metadata } from "next";
import { getCurrentLocale } from "@/lib/i18n-server";
import { forumData } from "@/lib/membership";
import { generatePageSeo } from "@/lib/seo";
import { ThreadDetailClient } from "./thread-detail-client";

interface ThreadPageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({
  params,
}: ThreadPageProps): Promise<Metadata> {
  const { id } = await params;
  const thread = forumData.threads.find((t) => t.id === id);
  const locale = await getCurrentLocale();
  return generatePageSeo({
    title: thread ? thread.title : "Diskusi Forum",
    description: thread
      ? thread.body.slice(0, 140)
      : "Detail thread diskusi komunitas LingkarKarya Club.",
    locale,
    pathname: `/forum/${id}`,
  });
}

export default async function ThreadPage({ params }: ThreadPageProps) {
  const { id } = await params;
  return <ThreadDetailClient threadId={id} />;
}
