
import Image from "next/image";
import Link from "next/link";

import { formatPrice } from "@/lib/format";
import type { CatalogueProduct } from "@/lib/products";

type Props = {
  product: CatalogueProduct;
};

export default function DatabaseProductCard({
  product,
}: Props) {
  const image = product.images[0];

  return (
    <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:shadow-md">
      <Link
        href={`/products/${product.id}`}
        className="relative block aspect-[3/2] bg-blue-50"
      >
        <Image
          src={
            image?.url ??
            "/images/product-placeholder.svg"
          }
          alt={image?.alt || product.title}
          fill
          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
          className="object-cover"
        />
      </Link>

      <div className="space-y-3 p-5">
        <Link
          href={`/categories/${product.category.path}`}
          className="text-xs font-semibold uppercase tracking-wide text-blue-600"
        >
          {product.category.name}
        </Link>

        <h2 className="line-clamp-2 text-lg font-semibold text-slate-900">
          <Link href={`/products/${product.id}`}>
            {product.title}
          </Link>
        </h2>

        <Link
          href={`/vendors/${product.vendor.slug}`}
          className="block text-sm text-slate-500 hover:text-blue-600"
        >
          {product.vendor.name}
        </Link>

        <p className="line-clamp-2 text-sm text-slate-600">
          {product.description}
        </p>

        <div className="flex items-center justify-between gap-2">
          <span className="text-xl font-bold text-blue-700">
            {formatPrice(product.priceCents)}
          </span>

          <span
            className={`rounded-full px-3 py-1 text-xs font-medium ${
              product.stock > 0
                ? "bg-green-50 text-green-700"
                : "bg-red-50 text-red-700"
            }`}
          >
            {product.stock > 0
              ? "In stock"
              : "Sold out"}
          </span>
        </div>

        <Link
          href={`/products/${product.id}`}
          className="block rounded-lg bg-blue-600 px-4 py-3 text-center text-sm font-semibold text-white hover:bg-blue-700"
        >
          View Details
        </Link>
      </div>
    </article>
  );
}
