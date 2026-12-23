
import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft, AlertCircle } from "lucide-react";

import ProductForm from "@/components/ProductForm";
import PageSkeleton from "@/components/PageSkeleton";
import { getProductFormData } from "@/lib/vendor-products";

async function NewProductContent() {
  const { vendors, categories } =
    await getProductFormData();

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link
        href="/vendor/products"
        className="inline-flex items-center gap-2 text-sm font-medium text-blue-600 hover:underline"
      >
        <ArrowLeft size={16} />
        Back to My Products
      </Link>

      <div>
        <h1 className="text-3xl font-bold text-slate-900">
          Add Product
        </h1>

        <p className="mt-2 text-slate-600">
          Create a new product for your campus store.
        </p>
      </div>

      {vendors.length === 0 ? (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-6">
          <AlertCircle
            size={24}
            className="shrink-0 text-amber-600"
          />

          <div>
            <h2 className="font-semibold text-amber-900">
              Vendor approval required
            </h2>

            <p className="mt-2 text-sm text-amber-800">
              You must have an approved store before
              creating products.
            </p>

            <Link
              href="/vendor/dashboard"
              className="mt-4 inline-block font-medium text-blue-600 hover:underline"
            >
              Return to Dashboard
            </Link>
          </div>
        </div>
      ) : (
        <ProductForm
          vendors={vendors}
          categories={categories}
        />
      )}
    </div>
  );
}

export default function NewProductPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewProductContent />
    </Suspense>
  );
}
