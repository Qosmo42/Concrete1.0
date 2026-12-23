import { Suspense } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ALL, bySlug } from "@/lib/hadana";
import Detail from "@/components/hadana/Detail";

export function generateStaticParams() {
  return ALL.map((p) => ({ slug: p.slug }));
}
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const p = bySlug((await params).slug);
  return { title: p?.name ?? "Product" };
}
// params are read inside <Suspense> so a navigation here paints the shell instantly
// (every slug is prerendered by generateStaticParams, so the fallback is rarely seen)
export default function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <Suspense fallback={<div className="hd-route-wait" aria-busy="true" />}>
      <Product params={params} />
    </Suspense>
  );
}
async function Product({ params }: { params: Promise<{ slug: string }> }) {
  const p = bySlug((await params).slug);
  if (!p) notFound();
  return <Detail p={p} />;
}
