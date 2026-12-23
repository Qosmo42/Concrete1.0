
import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";

import { getProducts } from "@/lib/products";
import PageSkeleton from "@/components/PageSkeleton";
import ProductFilters from "../_components/ProductFilters";
import DatabaseProductCard from "../_components/DatabaseProductCard";

export const metadata: Metadata = {
  title: "Products",
  description:
    "Browse products from approved CampusMart vendors.",
};

type SearchParams = Record<
  string,
  string | string[] | undefined
>;

type Props = {
  searchParams: Promise<SearchParams>;
};

function getString(value: string | string[] | undefined) {
  return typeof value === "string" ? value : undefined;
}

function getPrice(value: string | undefined) {
  if (!value?.trim()) return undefined;

  const number = Number(value);

  return Number.isFinite(number) &&
    number >= 0 &&
    number <= 21474836.47
    ? number
    : undefined;
}

async function ProductResults({ searchParams }: Props) {
  const params = await searchParams;

  const q = getString(params.q)?.trim().slice(0, 100);
  const category = getString(params.category);
  const min = getPrice(getString(params.min));
  const max = getPrice(getString(params.max));
  const sort = getString(params.sort);
  const requestedPage = Number(
    getString(params.page) ?? "1"
  );

  const result = await getProducts({
    q,
    category,
    min,
    max,
    sort,
    page: requestedPage,
  });

  function pageHref(page: number) {
    const nextParams = new URLSearchParams();

    for (const [key, value] of Object.entries(params)) {
      if (typeof value === "string" && key !== "page") {
        nextParams.set(key, value);
      }
    }

    nextParams.set("page", String(page));

    return `/products?${nextParams.toString()}`;
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-slate-900">
          Explore Products
        </h1>

        <p className="mt-2 text-slate-600">
          Browse products from our campus marketplace.
        </p>
      </div>

      <div className="grid gap-8 lg:grid-cols-[250px_1fr]">
        <aside>
          <ProductFilters />
        </aside>

        <section className="min-w-0 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600">
              {result.total.toLocaleString()} products found
            </p>

            <p className="text-sm text-slate-500">
              Page {result.page} of {result.totalPages}
            </p>
          </div>

          {result.products.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
              <h2 className="text-xl font-semibold">
                No products found
              </h2>

              <p className="mt-2 text-slate-500">
                Try changing your search or filters.
              </p>

              <Link
                href="/products"
                className="mt-5 inline-block rounded-lg bg-blue-600 px-5 py-3 text-white"
              >
                Clear Filters
              </Link>
            </div>
          ) : (
            <>
              <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {result.products.map((product) => (
                  <DatabaseProductCard
                    key={product.id}
                    product={product}
                  />
                ))}
              </div>

              <nav
                aria-label="Product pagination"
                className="flex items-center justify-center gap-4 pt-6"
              >
                {result.page > 1 && (
                  <Link
                    href={pageHref(result.page - 1)}
                    className="rounded-lg border border-slate-300 px-4 py-2 hover:bg-slate-100"
                  >
                    Previous
                  </Link>
                )}

                <span className="rounded-lg bg-blue-600 px-4 py-2 text-white">
                  {result.page} / {result.totalPages}
                </span>

                {result.page < result.totalPages && (
                  <Link
                    href={pageHref(result.page + 1)}
                    className="rounded-lg border border-slate-300 px-4 py-2 hover:bg-slate-100"
                  >
                    Next
                  </Link>
                )}
              </nav>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

export default function ProductsPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ProductResults {...props} />
    </Suspense>
  );
}
