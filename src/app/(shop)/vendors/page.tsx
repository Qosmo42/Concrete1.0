
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Store } from "lucide-react";

import { getVendors } from "@/lib/vendors";
import PageSkeleton from "@/components/PageSkeleton";

export const metadata: Metadata = {
  title: "Vendors",
  description: "Explore approved CampusMart vendors.",
};

async function VendorDirectory() {
  const vendors = await getVendors();

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-slate-900">
          Explore Vendors
        </h1>

        <p className="mt-2 text-slate-600">
          Discover trusted stores in our campus marketplace.
        </p>

        <p className="mt-4 text-sm font-medium text-blue-600">
          {vendors.length} approved vendors
        </p>
      </div>

      {vendors.length === 0 ? (
        <p className="rounded-xl border bg-white p-8 text-slate-500">
          No vendors are currently available.
        </p>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {vendors.map((vendor) => (
            <article
              key={vendor.id}
              className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:shadow-md"
            >
              <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <Store size={28} />
              </div>

              <h2 className="text-xl font-bold text-slate-900">
                {vendor.name}
              </h2>

              <p className="text-sm text-slate-600">
                {vendor.description}
              </p>

              <p className="text-sm font-medium text-slate-500">
                {vendor._count.products} products
              </p>

              <Link
                href={`/vendors/${vendor.slug}`}
                className="block rounded-lg bg-blue-600 px-4 py-3 text-center font-semibold text-white hover:bg-blue-700"
              >
                Visit Store
              </Link>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

export default function VendorsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <VendorDirectory />
    </Suspense>
  );
}
