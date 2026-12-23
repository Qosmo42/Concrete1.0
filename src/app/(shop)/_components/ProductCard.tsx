import Link from "next/link";
import {
  type Product,
  formatPrice,
  vendors,
} from "@/lib/mock-data";

export default function ProductCard({
  product,
}: {
  product: Product;
}) {
  const vendor = vendors.find(
    (item) => item.id === product.vendorId
  );

  return (
    <article className="overflow-hidden rounded-xl border border-slate-200 bg-white transition hover:shadow-lg">
      <Link href={`/products/${product.id}`}>
        <div className="flex h-44 items-center justify-center bg-blue-50">
          <span className="text-7xl" aria-hidden="true">
            {product.icon}
          </span>
        </div>
      </Link>

      <div className="p-5">
        <span className="text-xs font-medium uppercase text-blue-600">
          {product.category}
        </span>

        <Link href={`/products/${product.id}`}>
          <h2 className="mt-2 text-lg font-bold hover:text-blue-600">
            {product.title}
          </h2>
        </Link>

        {vendor && (
          <Link
            href={`/vendors/${vendor.slug}`}
            className="mt-1 block text-sm text-slate-500 hover:text-blue-600"
          >
            {vendor.name}
          </Link>
        )}

        <div className="mt-4 flex items-center justify-between gap-2">
          <span className="text-lg font-bold text-blue-600">
            {formatPrice(product.priceCents)}
          </span>

          <span
            className={`rounded-full px-2 py-1 text-xs ${
              product.stock > 0
                ? "bg-green-100 text-green-700"
                : "bg-red-100 text-red-700"
            }`}
          >
            {product.stock > 0 ? "In Stock" : "Sold Out"}
          </span>
        </div>

        <Link
          href={`/products/${product.id}`}
          className="mt-4 block rounded-lg bg-blue-600 px-4 py-2 text-center text-sm font-medium text-white hover:bg-blue-700"
        >
          View Details
        </Link>
      </div>
    </article>
  );
}