import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CtaBanner } from "@/components/HomeSections";
import { ServiceDetailBody } from "@/components/ServiceRows";
import { PageHeader } from "@/components/ui";
import { getService, services } from "@/data/services";

export function generateStaticParams() {
  return services.map((s) => ({ slug: s.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const s = getService((await params).slug);
  return { title: s?.title };
}

export default async function ServicePage({ params }: { params: Promise<{ slug: string }> }) {
  const s = getService((await params).slug);
  if (!s) notFound();
  return (
    <>
      <PageHeader eyebrow={`Service ${s.number}`} title={s.title}>
        {s.short}
      </PageHeader>
      <ServiceDetailBody s={s} />
      <CtaBanner />
    </>
  );
}
