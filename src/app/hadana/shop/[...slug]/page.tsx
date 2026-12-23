import { Suspense } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Catalog from "@/components/hadana/Catalog";
import { SECTIONS, productsFor, sectionFor } from "@/lib/hadana";

export function generateStaticParams() {
  return SECTIONS.map((s) => ({ slug: [...s.parts] }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string[] }> }): Promise<Metadata> {
  const s = sectionFor((await params).slug);
  return { title: s?.title ?? "Shop" };
}

export default function Shop({ params }: { params: Promise<{ slug: string[] }> }) {
  return (
    <Suspense fallback={<div className="hd-route-wait" aria-busy="true" />}>
      <ShopBody params={params} />
    </Suspense>
  );
}
async function ShopBody({ params }: { params: Promise<{ slug: string[] }> }) {
  const s = sectionFor((await params).slug);
  if (!s) notFound();
  return (
    <>
      <section className="hd-band">
        <div className="hd-wrap">
          <h1>All Products</h1>
          <p>{s.note}</p>
        </div>
      </section>
      <Catalog items={productsFor(s)} />
    </>
  );
}
