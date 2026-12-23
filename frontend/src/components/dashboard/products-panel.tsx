"use client";

import { useCallback, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Loader2, Pencil, Plus, RotateCcw, Search, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { ProductForm } from "@/components/dashboard/product-form";
import { api, ApiError } from "@/lib/api";
import { formatPrice, LOW_STOCK_THRESHOLD } from "@/lib/catalog";
import {
  canManageProduct,
  productToFormValues,
  stockEditSchema,
  toProductPayload,
  type ProductFormValues,
  type StockEditValues,
} from "@/lib/dashboard";
import type { Product, ProductListResponse, User } from "@/types/api";

const PAGE_SIZE = 20;

type FormState = { mode: "create" } | { mode: "edit"; product: Product } | null;

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof ApiError ? err.message : fallback;
}

function StockCell({
  product,
  editable,
  onSave,
}: {
  product: Product;
  editable: boolean;
  onSave: (stock: number) => Promise<void>;
}) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<StockEditValues>({
    resolver: zodResolver(stockEditSchema),
    defaultValues: { stock: product.stock },
  });

  useEffect(() => {
    reset({ stock: product.stock });
  }, [product.stock, reset]);

  const lowStock = product.stock < LOW_STOCK_THRESHOLD;

  if (!editable) {
    return (
      <div className="flex items-center gap-2">
        <span className="font-mono tabular-nums">{product.stock}</span>
        {lowStock && <Badge variant="warning">{product.stock === 0 ? "Out" : "Low"}</Badge>}
      </div>
    );
  }

  const inputId = `stock-${product.id}`;
  return (
    <form
      onSubmit={handleSubmit((values) => onSave(values.stock))}
      noValidate
      className="flex flex-col gap-1"
    >
      <div className="flex items-center gap-1.5">
        <Label htmlFor={inputId} className="sr-only">
          Stock for {product.title}
        </Label>
        <Input
          id={inputId}
          type="number"
          min="0"
          step="1"
          inputMode="numeric"
          aria-invalid={Boolean(errors.stock)}
          aria-describedby={errors.stock ? `${inputId}-error` : undefined}
          className="h-8 w-20 px-2 font-mono tabular-nums"
          {...register("stock", { valueAsNumber: true })}
        />
        <Button
          type="submit"
          size="icon"
          variant="outline"
          className="h-8 w-8"
          disabled={!isDirty || isSubmitting}
          aria-label={`Save stock for ${product.title}`}
        >
          {isSubmitting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </Button>
        {lowStock && <Badge variant="warning">{product.stock === 0 ? "Out" : "Low"}</Badge>}
      </div>
      {errors.stock && (
        <p id={`${inputId}-error`} role="alert" className="text-xs text-[var(--accent-danger)]">
          {errors.stock.message}
        </p>
      )}
    </form>
  );
}

export function ProductsPanel({ user }: { user: User }) {
  const [data, setData] = useState<ProductListResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const [formState, setFormState] = useState<FormState>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  // Debounce the search box so we don't request on every keystroke.
  useEffect(() => {
    const t = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({
      page: String(page),
      limit: String(PAGE_SIZE),
      sort: "newest",
    });
    if (search) params.set("search", search);

    setIsLoading(true);
    setLoadError(null);
    api
      .get<ProductListResponse>(`/products?${params.toString()}`)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) setLoadError(errorMessage(err, "Could not load products."));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [page, search, reloadKey]);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  function replaceProduct(updated: Product) {
    setData((prev) =>
      prev
        ? { ...prev, items: prev.items.map((p) => (p.id === updated.id ? { ...p, ...updated } : p)) }
        : prev
    );
  }

  async function handleFormSubmit(values: ProductFormValues) {
    setFormError(null);
    try {
      if (formState?.mode === "edit") {
        const updated = await api.patch<Product>(
          `/products/${formState.product.id}`,
          toProductPayload(values)
        );
        replaceProduct(updated);
        setNotice({ tone: "ok", text: `Saved “${updated.title}”.` });
      } else {
        const created = await api.post<Product>("/products", toProductPayload(values));
        setNotice({ tone: "ok", text: `Created “${created.title}”.` });
        setPage(1);
        reload();
      }
      setFormState(null);
    } catch (err) {
      setFormError(errorMessage(err, "Could not save the product."));
    }
  }

  async function handleStockSave(product: Product, stock: number) {
    try {
      const updated = await api.patch<Product>(`/products/${product.id}`, { stock });
      replaceProduct(updated);
      setNotice({ tone: "ok", text: `Stock for “${product.title}” set to ${stock}.` });
    } catch (err) {
      setNotice({ tone: "error", text: errorMessage(err, "Could not update stock.") });
    }
  }

  async function handleDelete(product: Product) {
    setBusyId(product.id);
    try {
      await api.delete(`/products/${product.id}`);
      setNotice({ tone: "ok", text: `Deleted “${product.title}”.` });
      setConfirmDeleteId(null);
      if (data && data.items.length === 1 && page > 1) setPage(page - 1);
      else reload();
    } catch (err) {
      setNotice({ tone: "error", text: errorMessage(err, "Could not delete the product.") });
    } finally {
      setBusyId(null);
    }
  }

  const items = data?.items ?? [];
  const totalPages = data?.totalPages ?? 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Label htmlFor="dashboard-product-search" className="sr-only">
            Search products
          </Label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-secondary)]"
            aria-hidden="true"
          />
          <Input
            id="dashboard-product-search"
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search title, category…"
            className="pl-9"
          />
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={reload} aria-label="Refresh products">
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setFormError(null);
              setFormState({ mode: "create" });
            }}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            New product
          </Button>
        </div>
      </div>

      <div aria-live="polite">
        {notice && (
          <p
            className={
              notice.tone === "ok"
                ? "rounded-md border border-[var(--accent-forest)] bg-[var(--accent-forest-soft)] px-3 py-2 text-sm text-[var(--accent-forest)]"
                : "rounded-md border border-[var(--accent-danger)] bg-[var(--accent-danger-soft)] px-3 py-2 text-sm text-[var(--accent-danger)]"
            }
          >
            {notice.text}
          </p>
        )}
      </div>

      {formState && (
        <ProductForm
          key={formState.mode === "edit" ? formState.product.id : "create"}
          mode={formState.mode}
          initialValues={formState.mode === "edit" ? productToFormValues(formState.product) : undefined}
          serverError={formError}
          onSubmit={handleFormSubmit}
          onCancel={() => setFormState(null)}
        />
      )}

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <caption className="sr-only">Store products</caption>
            <thead className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-xs uppercase tracking-wide text-[var(--ink-secondary)]">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-medium">Product</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Category</th>
                <th scope="col" className="px-4 py-2.5 font-medium text-right">Price</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Stock</th>
                <th scope="col" className="px-4 py-2.5 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {isLoading &&
                !data &&
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={`sk-${i}`}>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-48" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-20" /></td>
                    <td className="px-4 py-3"><Skeleton className="ml-auto h-4 w-16" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-8 w-24" /></td>
                    <td className="px-4 py-3"><Skeleton className="ml-auto h-8 w-32" /></td>
                  </tr>
                ))}

              {!isLoading && loadError && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center">
                    <p className="text-sm text-[var(--accent-danger)]">{loadError}</p>
                    <Button variant="outline" size="sm" className="mt-3" onClick={reload}>
                      Try again
                    </Button>
                  </td>
                </tr>
              )}

              {!isLoading && !loadError && items.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-sm text-[var(--ink-secondary)]">
                    {search ? `No products match “${search}”.` : "No products yet. Create your first listing."}
                  </td>
                </tr>
              )}

              {items.map((product) => {
                const editable = canManageProduct(user, product);
                const confirming = confirmDeleteId === product.id;
                return (
                  <tr key={product.id} className="align-top transition-colors duration-150 hover:bg-[var(--bg-canvas)]">
                    <td className="px-4 py-3">
                      <div className="font-medium text-[var(--ink-primary)]">{product.title}</div>
                      <div className="mt-0.5 flex items-center gap-2 text-xs text-[var(--ink-secondary)]">
                        <span className="font-mono">{product.slug}</span>
                        {product.sellerId === user.id ? (
                          <Badge variant="success">Yours</Badge>
                        ) : (
                          !editable && <Badge variant="outline">View only</Badge>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[var(--ink-secondary)]">{product.category}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{formatPrice(product.price)}</td>
                    <td className="px-4 py-3">
                      <StockCell
                        product={product}
                        editable={editable}
                        onSave={(stock) => handleStockSave(product, stock)}
                      />
                    </td>
                    <td className="px-4 py-3">
                      {editable ? (
                        <div className="flex justify-end gap-1.5">
                          {confirming ? (
                            <>
                              <Button
                                variant="destructive"
                                size="sm"
                                disabled={busyId === product.id}
                                onClick={() => handleDelete(product)}
                              >
                                {busyId === product.id && (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                                )}
                                Confirm delete
                              </Button>
                              <Button variant="outline" size="sm" onClick={() => setConfirmDeleteId(null)}>
                                Keep
                              </Button>
                            </>
                          ) : (
                            <>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setFormError(null);
                                  setFormState({ mode: "edit", product });
                                  window.scrollTo({ top: 0, behavior: "smooth" });
                                }}
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                Edit
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setConfirmDeleteId(product.id)}
                                aria-label={`Delete ${product.title}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </Button>
                            </>
                          )}
                        </div>
                      ) : (
                        <p className="text-right text-xs text-[var(--ink-secondary)]">
                          Listed by {product.seller?.name ?? "another seller"}
                        </p>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border-hairline)] px-4 py-2.5 text-xs text-[var(--ink-secondary)]">
          <span className="font-mono tabular-nums">
            {data ? `${data.total} products · page ${data.page} of ${Math.max(1, totalPages)}` : " "}
          </span>
          <div className="flex gap-1.5">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1 || isLoading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages || isLoading}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
