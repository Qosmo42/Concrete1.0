
import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { Heart, ShoppingBag } from "lucide-react";

import { getBuyerWishlist } from "@/lib/wishlist";
import { formatPrice } from "@/lib/format";

import WishlistButton from "@/components/WishlistButton";
import StatCard from "@/components/StatCard";
import PageSkeleton from "@/components/PageSkeleton";

export const metadata = {
  title: "My Wishlist",
};

async function WishlistContent() {
  const items = await getBuyerWishlist();

  const availableCount = items.filter(
    ({ product }) =>
      product.status === "PUBLISHED" &&
      product.vendor.status === "APPROVED" &&
      product.stock > 0
  ).length;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-slate-900">
          My Wishlist
        </h1>

        <p className="mt-2 text-slate-600">
          Save your favorite products and find them
          easily whenever you return.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard
          title="Saved Products"
          value={items.length}
          description="Products in your wishlist"
        />

        <StatCard
          title="Available Products"
          value={availableCount}
          description="Saved products currently in stock"
        />
      </div>

      {items.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center">
          <Heart
            size={52}
            className="mx-auto text-slate-300"
          />

          <h2 className="mt-4 text-xl font-semibold text-slate-900">
            Your wishlist is empty
          </h2>

          <p className="mt-2 text-slate-500">
            Browse the marketplace and save products
            you are interested in.
          </p>

          <Link
            href="/products"
            className="mt-6 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-3 font-medium text-white hover:bg-blue-700"
          >
            <ShoppingBag size={18} />
            Browse Products
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map(({ product }) => {
            const isPublished =
              product.status === "PUBLISHED" &&
              product.vendor.status === "APPROVED";

            const isAvailable =
              isPublished && product.stock > 0;

            const image = product.images[0];

            return (
              <article
                key={product.id}
                className="flex flex-col gap-5 rounded-xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center"
              >
                <div className="relative h-32 w-32 shrink-0 overflow-hidden rounded-lg bg-slate-100">
                  <Image
                    src={
                      image?.url ??
                      "/images/product-placeholder.svg"
                    }
                    alt={image?.alt || product.title}
                    fill
                    sizes="128px"
                    className="object-contain"
                  />
                </div>

                <div className="min-w-0 flex-1 space-y-2">
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                    {product.category.name}
                  </p>

                  <h2 className="text-lg font-semibold text-slate-900">
                    {isPublished ? (
                      <Link
                        href={`/products/${product.id}`}
                        className="hover:text-blue-600"
                      >
                        {product.title}
                      </Link>
                    ) : (
                      product.title
                    )}
                  </h2>

                  <p className="text-sm text-slate-500">
                    Sold by {product.vendor.name}
                  </p>

                  <p className="text-xl font-bold text-blue-600">
                    {formatPrice(product.priceCents)}
                  </p>

                  <p
                    className={`text-sm font-medium ${
                      isAvailable
                        ? "text-green-700"
                        : "text-red-600"
                    }`}
                  >
                    {!isPublished
                      ? "No longer available"
                      : product.stock > 0
                        ? `${product.stock} in stock`
                        : "Out of stock"}
                  </p>
                </div>

                <div className="flex flex-wrap gap-3 sm:flex-col">
                  {isPublished && (
                    <Link
                      href={`/products/${product.id}`}
                      className="rounded-lg bg-blue-600 px-4 py-3 text-center text-sm font-medium text-white hover:bg-blue-700"
                    >
                      View Product
                    </Link>
                  )}

                  <WishlistButton
                    productId={product.id}
                    initialSaved={true}
                    variant="remove"
                  />
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function WishlistPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <WishlistContent />
    </Suspense>
  );
}
