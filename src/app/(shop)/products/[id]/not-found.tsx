import Link from "next/link";

export default function ProductNotFound() {
  return (
    <div className="py-24 text-center">
      <p className="text-7xl font-bold text-blue-600">
        404
      </p>

      <h1 className="mt-6 text-3xl font-bold">
        Product Not Found
      </h1>

      <p className="mt-4 text-slate-600">
        The product you are looking for does not exist
        or is no longer available.
      </p>

      <Link
        href="/products"
        className="mt-8 inline-block rounded-lg bg-blue-600 px-6 py-3 font-medium text-white"
      >
        Browse Other Products
      </Link>
    </div>
  );
}