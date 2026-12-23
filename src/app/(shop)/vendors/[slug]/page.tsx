
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Store } from "lucide-react";

import {
  getVendors,
  getVendorBySlug,
  getVendorProducts,
} from "@/lib/vendors";

import PageSkeleton from "@/components/PageSkeleton";
import DatabaseProductCard from "../../_components/DatabaseProductCard";

type Props = {
  params: Promise<{ slug: string }>;
};

export async function generateStaticParams() {
  const vendors = await getVendors();

  return vendors.map((vendor) => ({
    slug: vendor.slug,
  }));
}

export async function generateMetadata({
  params,
}: Props): Promise<Metadata> {
  const { slug } = await params;
  const vendor = await getVendorBySlug(slug);

  if (!vendor) {
    return { title: "Vendor Not Found" };
  }

  return {
    title: vendor.name,
    description:
      vendor.description || `Shop at ${vendor.name}`,
  };
}

async function VendorStorefront({ params }: Props) {
  const { slug } = await params;

  const vendor = await getVendorBySlug(slug);

  if (!vendor) {
    notFound();
  }

  const products = await getVendorProducts(vendor.id);

  return (
    <div className="space-y-8">
      <Link
        href="/vendors"
        className="text-sm font-medium text-blue-600 hover:underline"
      >
        Back to Vendors
      </Link>

      <section className="rounded-2xl bg-gradient-to-r from-blue-700 to-indigo-600 p-8 text-white md:p-12">
        <Store size={42} className="mb-5" />

        <h1 className="text-4xl font-bold">
          {vendor.name}
        </h1>

        <p className="mt-4 max-w-2xl text-blue-100">
          {vendor.description}
        </p>

        <p className="mt-5 font-semibold">
          {vendor._count.products} available products
        </p>
      </section>

      <section className="space-y-6">
        <h2 className="text-2xl font-bold text-slate-900">
          Store Products
        </h2>

        {products.length === 0 ? (
          <p className="rounded-xl border bg-white p-8 text-slate-500">
            This vendor has no published products.
          </p>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {products.map((product) => (
              <DatabaseProductCard
                key={product.id}
                product={product}
              />
            ))}
          </div>
        )}

        {vendor._count.products > products.length && (
          <p className="text-sm text-slate-500">
            Showing the latest {products.length} products.
          </p>
        )}
      </section>
    </div>
  );
}

export default function VendorPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <VendorStorefront {...props} />
    </Suspense>
  );
}
