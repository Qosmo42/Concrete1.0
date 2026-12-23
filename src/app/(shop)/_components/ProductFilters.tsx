"use client";

import Link from "next/link";
import {
  useRouter,
  useSearchParams,
} from "next/navigation";

export default function ProductFilters() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const inputClass =
    "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:outline-blue-500";

  function applyFilters(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    const formData = new FormData(event.currentTarget);

    const params = new URLSearchParams(
      searchParams.toString()
    );

    const fields = ["category", "min", "max", "sort"];

    for (const field of fields) {
      const value = String(
        formData.get(field) ?? ""
      ).trim();

      if (value) {
        params.set(field, value);
      } else {
        params.delete(field);
      }
    }

    params.delete("page");

    const queryString = params.toString();

    router.replace(
      queryString
        ? `/products?${queryString}`
        : "/products",
      { scroll: false }
    );
  }

  return (
    <aside className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">
          Filters
        </h2>

        <Link
          href="/products"
          className="text-sm font-medium text-blue-600 hover:underline"
        >
          Clear All
        </Link>
      </div>

      <form
        key={searchParams.toString()}
        onSubmit={applyFilters}
        className="mt-6 space-y-5"
      >
        <div>
          <label
            htmlFor="category"
            className="mb-2 block text-sm font-medium"
          >
            Category
          </label>

          <select
            id="category"
            name="category"
            defaultValue={
              searchParams.get("category") ?? ""
            }
            className={inputClass}
          >
            <option value="">All Categories</option>
            <option value="books">Books</option>
            <option value="electronics">
              Electronics
            </option>
            <option value="stationery">
              Stationery
            </option>
            <option value="clothing">Clothing</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="min"
            className="mb-2 block text-sm font-medium"
          >
            Minimum Price (PKR)
          </label>

          <input
            id="min"
            name="min"
            type="number"
            min={0}
            step="0.01"
            placeholder="0"
            defaultValue={searchParams.get("min") ?? ""}
            className={inputClass}
          />
        </div>

        <div>
          <label
            htmlFor="max"
            className="mb-2 block text-sm font-medium"
          >
            Maximum Price (PKR)
          </label>

          <input
            id="max"
            name="max"
            type="number"
            min={0}
            step="0.01"
            placeholder="Any price"
            defaultValue={searchParams.get("max") ?? ""}
            className={inputClass}
          />
        </div>

        <div>
          <label
            htmlFor="sort"
            className="mb-2 block text-sm font-medium"
          >
            Sort By
          </label>

          <select
            id="sort"
            name="sort"
            defaultValue={
              searchParams.get("sort") ?? ""
            }
            className={inputClass}
          >
            <option value="">Default</option>
            <option value="price-asc">
              Price: Low to High
            </option>
            <option value="price-desc">
              Price: High to Low
            </option>
            <option value="name-asc">
              Name: A to Z
            </option>
            <option value="name-desc">
              Name: Z to A
            </option>
          </select>
        </div>

        <button
          type="submit"
          className="w-full rounded-lg bg-blue-600 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-700"
        >
          Apply Filters
        </button>
      </form>
    </aside>
  );
}