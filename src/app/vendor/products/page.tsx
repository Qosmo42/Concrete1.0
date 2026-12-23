
import { Suspense } from "react";
import Link from "next/link";
import Image from "next/image";
import ArchiveProductButton from "@/components/ArchiveProductButton";
import {
  Plus,
  Package,
  Pencil,
  ExternalLink,
  AlertCircle,
} from "lucide-react";

import StatCard from "@/components/StatCard";
import PageSkeleton from "@/components/PageSkeleton";

import { getVendorInventory } from "@/lib/vendor-products";
import { formatPrice } from "@/lib/format";

async function VendorProductsContent() {
  const data = await getVendorInventory();

  const publishedCount = data.products.filter(
    (product) => product.status === "PUBLISHED"
  ).length;

  const outOfStockCount = data.products.filter(
    (product) => product.stock === 0
  ).length;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">
            My Products
          </h1>

          <p className="mt-2 text-slate-600">
            Manage your product catalogue and inventory.
          </p>
        </div>

        {data.canCreateProduct && (
          <Link
            href="/vendor/products/new"
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-3 font-medium text-white hover:bg-blue-700"
          >
            <Plus size={20} />
            Add Product
          </Link>
        )}
      </div>

      {!data.canCreateProduct && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-5">
          <AlertCircle
            size={22}
            className="shrink-0 text-amber-600"
          />

          <p className="text-sm text-amber-800">
            You need an approved vendor profile before
            you can create products.
          </p>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          title="Total Products"
          value={data.products.length}
          description="Products in your inventory"
        />

        <StatCard
          title="Published"
          value={publishedCount}
          description="Products marked as published"
        />

        <StatCard
          title="Out of Stock"
          value={outOfStockCount}
          description="Products requiring restocking"
        />
      </div>

      {data.products.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center">
          <Package
            size={48}
            className="mx-auto text-slate-300"
          />

          <h2 className="mt-4 text-xl font-semibold text-slate-900">
            No products yet
          </h2>

          <p className="mt-2 text-slate-500">
            Add your first product to start building
            your campus store.
          </p>

          {data.canCreateProduct && (
            <Link
              href="/vendor/products/new"
              className="mt-6 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-3 font-medium text-white hover:bg-blue-700"
            >
              <Plus size={18} />
              Add Your First Product
            </Link>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[800px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th scope="col" className="p-4">Product</th>
                <th scope="col" className="p-4">Category</th>
                <th scope="col" className="p-4">Price</th>
                <th scope="col" className="p-4">Stock</th>
                <th scope="col" className="p-4">Status</th>
                <th scope="col" className="p-4">Actions</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-200">
              {data.products.map((product) => (
                <tr
                  key={product.id}
                  className="hover:bg-slate-50"
                >
                  <td className="p-4">
                    <div className="flex items-center gap-3">
                      <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-slate-100">
                        <Image
                          src={
                            product.images[0]?.url ??
                            "/images/product-placeholder.svg"
                          }
                          alt={
                            product.images[0]?.alt ||
                            product.title
                          }
                          fill
                          sizes="56px"
                          className="object-cover"
                        />
                      </div>

                      <div>
                        <p className="font-semibold text-slate-900">
                          {product.title}
                        </p>

                        <p className="text-xs text-slate-500">
                          {product.vendor.name}
                        </p>
                      </div>
                    </div>
                  </td>

                  <td className="p-4 text-slate-600">
                    {product.category.name}
                  </td>

                  <td className="whitespace-nowrap p-4 font-medium">
                    {formatPrice(product.priceCents)}
                  </td>

                  <td className="p-4">
                    <span
                      className={`font-medium ${
                        product.stock === 0
                          ? "text-red-600"
                          : product.stock <= 5
                            ? "text-amber-600"
                            : "text-green-700"
                      }`}
                    >
                      {product.stock}
                    </span>
                  </td>

                  <td className="p-4">
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${
                        product.status === "PUBLISHED"
  ? "bg-green-100 text-green-700"
  : product.status === "DRAFT"
    ? "bg-amber-100 text-amber-700"
    : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {product.status}
                    </span>
                  </td>

                  
<td className="p-4">
  <div className="flex flex-wrap items-center gap-3">
    <Link
      href={`/vendor/products/${product.id}/edit`}
      className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline"
    >
      <Pencil size={15} />
      Edit
    </Link>

    {product.status === "PUBLISHED" &&
      product.vendor.status === "APPROVED" && (
        <Link
          href={`/products/${product.id}`}
          aria-label={`View ${product.title}`}
          className="text-slate-500 hover:text-blue-600"
        >
          <ExternalLink size={17} />
        </Link>
      )}

    {product.status !== "ARCHIVED" &&
      product.vendor.status === "APPROVED" && (
        <ArchiveProductButton
          productId={product.id}
          productTitle={product.title}
        />
      )}
  </div>
</td>

                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function VendorProductsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <VendorProductsContent />
    </Suspense>
  );
}
