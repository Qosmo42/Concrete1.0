
"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Save, LoaderCircle } from "lucide-react";

import { updateProductAction } from "@/actions/products";

type Props = {
  product: {
    id: string;
    title: string;
    description: string;
    categoryId: string;
    priceCents: number;
    stock: number;
    updatedAt: string;
    status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
    vendor: {
      name: string;
    };
  };

  categories: {
    id: string;
    name: string;
    path: string;
  }[];
};

const inputClass =
  "mt-2 w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

export default function EditProductForm({
  product,
  categories,
}: Props) {
  const [state, formAction, pending] = useActionState(
    updateProductAction,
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
      <input
        type="hidden"
        name="productId"
        value={product.id}
      />

      <input
        type="hidden"
        name="expectedUpdatedAt"
        value={product.updatedAt}
      />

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
          <label className="text-sm font-medium text-slate-700">
            Store
          </label>

          <p className="mt-2 rounded-lg bg-slate-100 px-4 py-3 text-slate-600">
            {product.vendor.name}
          </p>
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
            defaultValue={product.title}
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
            defaultValue={product.description}
            rows={5}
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
            defaultValue={product.categoryId}
            required
            className={inputClass}
          >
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
              defaultValue={
                (product.priceCents / 100).toFixed(2)
              }
              min="0.01"
              max="21474836.47"
              step="0.01"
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
              defaultValue={product.stock}
              min="0"
              max="100000"
              step="1"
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
            defaultValue={product.status}
            className={inputClass}
          >
            <option value="DRAFT">
              Draft — Save privately
            </option>

            <option value="PUBLISHED">
              Published — Visible in marketplace
            </option>

            <option value="ARCHIVED">
              Archived — Hidden from marketplace
            </option>
          </select>

          {fieldError("status")}
        </div>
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

          {pending ? "Saving..." : "Save Changes"}
        </button>
      </div>
    </form>
  );
}
