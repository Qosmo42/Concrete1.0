import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { getProduct, products } from "@/data/products";
import { inr } from "@/lib/whatsapp";
import ProductCard from "@/components/ProductCard";
import ProductDetail from "@/components/ProductDetail";
import ProductGallery from "@/components/ProductGallery";
import Reveal from "@/components/Reveal";

export function generateStaticParams() {
  return products.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const product = getProduct(slug);
  if (!product) return { title: "Product not found" };
  return {
    title: product.name,
    description: `${product.blurb} ${product.color.name} · ${product.fabric} · ${inr(product.price)} at ${"Lakshmi Kurti Collection"}.`,
    openGraph: {
      title: product.name,
      description: product.blurb,
      images: [product.image],
    },
  };
}

export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const product = getProduct(slug);
  if (!product) notFound();

  const related = products
    .filter((p) => p.slug !== product.slug && p.category === product.category)
    .concat(products.filter((p) => p.slug !== product.slug && p.category !== product.category))
    .slice(0, 4);

  return (
    <div className="container" style={{ paddingBlock: "36px clamp(64px,9vw,120px)" }}>
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link href="/">Home</Link>
        <ChevronRight size={13} />
        <Link href="/shop/">Shop</Link>
        <ChevronRight size={13} />
        <Link href={`/shop/?category=${encodeURIComponent(product.category)}`}>{product.category}</Link>
        <ChevronRight size={13} />
        <span aria-current="page" style={{ color: "var(--ink)", fontWeight: 700 }}>{product.name}</span>
      </nav>

      <div className="detail-grid">
        <Reveal>
          <ProductGallery
            images={product.gallery ?? [product.image]}
            alt={`${product.name} in ${product.color.name}`}
            badge={product.badge}
          />
        </Reveal>
        <ProductDetail product={product} />
      </div>

      <section style={{ marginTop: "clamp(56px,8vw,100px)" }} aria-labelledby="related-heading">
        <Reveal className="section-head">
          <div>
            <span className="eyebrow">You may also love</span>
            <h2 id="related-heading">Complete the look</h2>
          </div>
          <Link href="/shop/" className="btn btn-outline btn-sm">Shop all kurtis</Link>
        </Reveal>
        <div className="grid-products">
          {related.map((p, i) => (
            <Reveal key={p.slug} delay={(i % 4) * 0.07}>
              <ProductCard product={p} />
            </Reveal>
          ))}
        </div>
      </section>
    </div>
  );
}
