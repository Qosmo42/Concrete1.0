import React from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Navbar } from "@/components/Navbar";
import { ProductDetailClient } from "@/components/ProductDetailClient";
import { Footer } from "@/components/Footer";
import { PRODUCTS, getProductBySlug } from "@/data/site";

interface ProductPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  return PRODUCTS.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({
  params,
}: ProductPageProps): Promise<Metadata> {
  const { slug } = await params;
  const product = getProductBySlug(slug);
  if (!product) {
    return { title: "Product Not Found — Tech Tears Ltd." };
  }
  return {
    title: `${product.name} — Tech Tears Ltd.`,
    description: `${product.specLine}. ${product.summary}`,
  };
}

export default async function ProductDetailPage({ params }: ProductPageProps) {
  const { slug } = await params;
  const product = getProductBySlug(slug);

  if (!product) {
    notFound();
  }

  const sameCategory = PRODUCTS.filter(
    (p) => p.category === product.category && p.id !== product.id
  );
  const others = PRODUCTS.filter(
    (p) => p.category !== product.category && p.id !== product.id
  );
  const related = [...sameCategory, ...others].slice(0, 4);

  return (
    <>
      <Navbar />
      <ProductDetailClient product={product} related={related} />
      <Footer />
    </>
  );
}
