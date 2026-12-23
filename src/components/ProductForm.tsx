
"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Save, LoaderCircle } from "lucide-react";

import { createProductAction } from "@/actions/products";

type Props = {
  vendors: {
    id: string;
    name: string;
  }[];

  categories: {
    id: string;
    name: string;
    path: string;
  }[];
};

const inputClass =
  "mt-2 w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

export default function ProductForm({
  vendors,
  categories,
}: Props) {
  const [state, formAction, pending] = useActionState(
    createProductAction,
    {}
  );

  function fieldError(name: string) {
    const message = state.fieldErrors?.[name]?.[0];

    return message ? (
      <p className="mt-1 text-sm text-red-600">
        {message}
      </p>
    ) : null;
  }

  return (
    <form action={formAction} className="space-y-6">
      {state.error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {state.error}
        </div>
      )}

      <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-xl font-semibold text-slate-900">
          Basic Information
        </h2>

        <div>
          <label
            htmlFor="vendorId"
            className="text-sm font-medium text-slate-700"
          >
            Store
          </label>

          <select
            id="vendorId"
            name="vendorId"
            required
            className={inputClass}
          >
            {vendors.map((vendor) => (
              <option key={vendor.id} value={vendor.id}>
                {vendor.name}
              </option>
            ))}
          </select>

          {fieldError("vendorId")}
        </div>

        <div>
          <label
            htmlFor="title"
            className="text-sm font-medium text-slate-700"
          >
            Product Title
          </label>

          <input
            id="title"
            name="title"
            type="text"
            placeholder="e.g. Wireless Mouse"
            required
            minLength={3}
            maxLength={150}
            className={inputClass}
          />

          {fieldError("title")}
        </div>

        <div>
          <label
            htmlFor="description"
            className="text-sm font-medium text-slate-700"
          >
            Description
          </label>

          <textarea
            id="description"
            name="description"
            rows={5}
            placeholder="Describe your product..."
            required
            minLength={10}
            maxLength={5000}
            className={inputClass}
          />

          {fieldError("description")}
        </div>

        <div>
          <label
            htmlFor="categoryId"
            className="text-sm font-medium text-slate-700"
          >
            Category
          </label>

          <select
            id="categoryId"
            name="categoryId"
            defaultValue=""
            required
            className={inputClass}
          >
            <option value="" disabled>
              Select a category
            </option>

            {categories.map((category) => (
              <option
                key={category.id}
                value={category.id}
              >
                {category.path.replaceAll("/", " / ")}
              </option>
            ))}
          </select>

          {fieldError("categoryId")}
        </div>
      </section>

      <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-xl font-semibold text-slate-900">
          Pricing and Inventory
        </h2>

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label
              htmlFor="price"
              className="text-sm font-medium text-slate-700"
            >
              Price (PKR)
            </label>

            <input
              id="price"
              name="price"
              type="number"
              min="0.01"
              max="21474836.47"
              step="0.01"
              placeholder="1500"
              required
              className={inputClass}
            />

            {fieldError("price")}
          </div>

          <div>
            <label
              htmlFor="stock"
              className="text-sm font-medium text-slate-700"
            >
              Stock Quantity
            </label>

            <input
              id="stock"
              name="stock"
              type="number"
              min="0"
              max="100000"
              step="1"
              defaultValue="0"
              required
              className={inputClass}
            />

            {fieldError("stock")}
          </div>
        </div>

        <div>
          <label
            htmlFor="status"
            className="text-sm font-medium text-slate-700"
          >
            Publication Status
          </label>

          <select
            id="status"
            name="status"
            defaultValue="DRAFT"
            className={inputClass}
          >
            <option value="DRAFT">
              Draft — Save privately
            </option>

            <option value="PUBLISHED">
              Published — Visible in marketplace
            </option>
          </select>

          {fieldError("status")}
        </div>
      </section>

      <section className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6">
        <h2 className="font-semibold text-slate-900">
          Product Images
        </h2>

        <p className="mt-2 text-sm text-slate-500">
  Save your product first. You can then upload up to
  five images from the Edit Product page.
</p>
      </section>

      <div className="flex flex-wrap justify-end gap-3">
        <Link
          href="/vendor/products"
          className="rounded-lg border border-slate-300 bg-white px-5 py-3 font-medium text-slate-700 hover:bg-slate-50"
        >
          Cancel
        </Link>

        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-3 font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pending ? (
            <LoaderCircle
              size={18}
              className="animate-spin"
            />
          ) : (
            <Save size={18} />
          )}

          {pending ? "Creating..." : "Create Product"}
        </button>
      </div>
    </form>
  );
}
