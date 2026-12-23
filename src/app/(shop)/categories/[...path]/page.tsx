
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";

import {
  getRootCategories,
  getCategoryByPath,
  getChildCategories,
} from "@/lib/categories";

import { getProducts } from "@/lib/products";
import PageSkeleton from "@/components/PageSkeleton";
import DatabaseProductCard from "../../_components/DatabaseProductCard";

type Props = {
  params: Promise<{ path: string[] }>;
};

export async function generateStaticParams() {
  const categories = await getRootCategories();

  return categories.map((category) => ({
    path: category.path.split("/"),
  }));
}

export async function generateMetadata({
  params,
}: Props): Promise<Metadata> {
  const { path } = await params;

  const category = await getCategoryByPath(
    path.join("/")
  );

  if (!category) {
    return {
      title: "Category Not Found",
    };
  }

  return {
    title: category.name,
    description: `Explore ${category.name} products on CampusMart.`,
  };
}

async function CategoryContent({ params }: Props) {
  const { path } = await params;
  const fullPath = path.join("/");

  const category = await getCategoryByPath(fullPath);

  if (!category) {
    notFound();
  }

  const [children, result] = await Promise.all([
    getChildCategories(category.id),
    getProducts({
      category: fullPath,
      page: 1,
    }),
  ]);

  return (
    <div className="space-y-8">
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-2 text-sm text-slate-500"
      >
        <Link href="/">Home</Link>

        {path.map((segment, index) => (
          <span
            key={path.slice(0, index + 1).join("/")}
            className="flex items-center gap-2"
          >
            <span>/</span>

            <Link
              href={`/categories/${path
                .slice(0, index + 1)
                .join("/")}`}
              className="capitalize hover:text-blue-600"
            >
              {segment.replaceAll("-", " ")}
            </Link>
          </span>
        ))}
      </nav>

      <section className="rounded-2xl bg-blue-50 p-8">
        <h1 className="text-4xl font-bold text-slate-900">
          {category.name}
        </h1>

        <p className="mt-3 text-slate-600">
          Explore {result.total} products in this category.
        </p>
      </section>

      {children.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-xl font-bold text-slate-900">
            Subcategories
          </h2>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {children.map((child) => (
              <Link
                key={child.id}
                href={`/categories/${child.path}`}
                className="rounded-xl border border-slate-200 bg-white p-5 font-semibold text-slate-700 transition hover:border-blue-500 hover:text-blue-600"
              >
                {child.name}
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-6">
        <h2 className="text-2xl font-bold text-slate-900">
          Products
        </h2>

        {result.products.length === 0 ? (
          <p className="rounded-xl border bg-white p-8 text-slate-500">
            No products are available in this category.
          </p>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {result.products.map((product) => (
              <DatabaseProductCard
                key={product.id}
                product={product}
              />
            ))}
          </div>
        )}

        <Link
          href={`/products?category=${encodeURIComponent(
            fullPath
          )}`}
          className="inline-block rounded-lg bg-blue-600 px-6 py-3 font-semibold text-white hover:bg-blue-700"
        >
          View All {result.total} Products
        </Link>
      </section>
    </div>
  );
}

export default function CategoryPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <CategoryContent {...props} />
    </Suspense>
  );
}
