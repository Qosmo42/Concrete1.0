"use client";

import { useEffect, useMemo, useState } from "react";
import { Ban, Eye, LayoutGrid, List, Package, Pencil, Plus, RotateCw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ProductDetailsModal, DeactivateProductModal } from "@/components/products/product-details-modal";
import { ProductFormModal } from "@/components/products/product-form-modal";
import { ProductStatus, StockStatus } from "@/components/products/product-status";
import { usePreferences } from "@/hooks/use-preferences";
import { formatCurrency } from "@/lib/currency";

function ProductActions({ product, onDetails, onEdit, onDeactivate, t }) {
  return (
    <div className="flex items-center gap-1">
      <Button type="button" variant="ghost" size="icon" aria-label={`${t.viewDetails}: ${product.name}`} onClick={() => onDetails(product)}>
        <Eye size={17} />
      </Button>
      <Button type="button" variant="ghost" size="icon" aria-label={`${t.edit}: ${product.name}`} onClick={() => onEdit(product)}>
        <Pencil size={17} />
      </Button>
      {product.isActive && (
        <Button type="button" variant="ghost" size="icon" aria-label={`${t.deactivate}: ${product.name}`} onClick={() => onDeactivate(product)}>
          <Ban size={17} />
        </Button>
      )}
    </div>
  );
}

function ProductCard({ product, language, onDetails, onEdit, onDeactivate, t }) {
  return (
    <Card className="flex min-w-0 flex-col gap-4 rounded-2xl p-4">
      <div className="flex min-w-0 items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
          <Package size={20} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <button type="button" className="block max-w-full truncate text-start font-semibold hover:text-primary" onClick={() => onDetails(product)}>
            {language === "ar" ? product.nameAr : product.name}
          </button>
          <p className="mt-1 truncate text-xs text-muted-foreground" dir="ltr">{product.sku}</p>
        </div>
        <ProductStatus active={product.isActive} />
      </div>
      <div className="grid grid-cols-2 gap-3 border-y py-3 text-sm">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">{t.category}</p>
          <p className="mt-1 truncate font-medium">{language === "ar" ? product.category?.nameAr : product.category?.name}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">{t.stockQuantity}</p>
          <p className="mt-1 font-semibold">{product.stockQuantity}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">{t.sellingPrice}</p>
          <p className="mt-1 font-semibold">{formatCurrency(product.priceMinor, language)}</p>
        </div>
        <div className="flex items-end">
          <StockStatus quantity={product.stockQuantity} />
        </div>
      </div>
      <div className="flex justify-end">
        <ProductActions product={product} onDetails={onDetails} onEdit={onEdit} onDeactivate={onDeactivate} t={t} />
      </div>
    </Card>
  );
}

export default function ProductManager() {
  const { t, language } = usePreferences();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("active");
  const [stockFilter, setStockFilter] = useState("all");
  const [sort, setSort] = useState("newest");
  const [view, setView] = useState("table");
  const [formOpen, setFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [detailsProduct, setDetailsProduct] = useState(null);
  const [deactivationTarget, setDeactivationTarget] = useState(null);
  const [deactivating, setDeactivating] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [productResponse, categoryResponse] = await Promise.all([
          fetch("/api/products?status=all&limit=250", { cache: "no-store" }),
          fetch("/api/categories", { cache: "no-store" }),
        ]);
        if (!productResponse.ok || !categoryResponse.ok) throw new Error(t.productsLoadFailure);
        const [productResult, categoryResult] = await Promise.all([
          productResponse.json(),
          categoryResponse.json(),
        ]);
        if (!cancelled) {
          setProducts(productResult.products);
          setCategories(categoryResult.categories);
          setLoadError("");
        }
      } catch {
        if (!cancelled) setLoadError(t.productsLoadFailure);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [reloadKey, t.productsLoadFailure]);

  const visibleProducts = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase(language === "ar" ? "ar-PS" : "en-IL");
    const matches = products.filter((product) => {
      if (statusFilter === "active" && !product.isActive) return false;
      if (statusFilter === "inactive" && product.isActive) return false;
      if (categoryFilter !== "all" && product.categoryId !== categoryFilter) return false;
      if (stockFilter === "out" && product.stockQuantity !== 0) return false;
      if (stockFilter === "low" && (product.stockQuantity === 0 || product.stockQuantity > 5)) return false;
      if (stockFilter === "available" && product.stockQuantity <= 5) return false;
      if (!needle) return true;
      return [product.name, product.nameAr, product.sku, product.barcode]
        .filter(Boolean)
        .some((value) => value.toLocaleLowerCase(language === "ar" ? "ar-PS" : "en-IL").includes(needle));
    });

    return matches.sort((first, second) => {
      if (sort === "oldest") return new Date(first.createdAt) - new Date(second.createdAt);
      if (sort === "name") return first.name.localeCompare(second.name, language === "ar" ? "ar" : "en");
      if (sort === "quantity") return first.stockQuantity - second.stockQuantity;
      if (sort === "price") return first.priceMinor - second.priceMinor;
      return new Date(second.createdAt) - new Date(first.createdAt);
    });
  }, [products, query, categoryFilter, statusFilter, stockFilter, sort, language]);

  function startCreate() {
    setEditingProduct(null);
    setFormOpen(true);
  }

  function startEdit(product) {
    setDetailsProduct(null);
    setEditingProduct(product);
    setFormOpen(true);
  }

  function saved(message) {
    setFormOpen(false);
    setEditingProduct(null);
    setNotice({ message, type: "success" });
    setReloadKey((value) => value + 1);
  }

  function requestDeactivation(product) {
    setDetailsProduct(null);
    setDeactivationTarget(product);
  }

  async function deactivateProduct() {
    if (!deactivationTarget) return;
    setDeactivating(true);
    try {
      const response = await fetch(`/api/products/${deactivationTarget.id}`, { method: "DELETE" });
      if (!response.ok) throw new Error(t.productSaveError);
      setDeactivationTarget(null);
      setNotice({ message: t.productDeactivated, type: "success" });
      setReloadKey((value) => value + 1);
    } catch {
      setNotice({ message: t.productSaveError, type: "error" });
    } finally {
      setDeactivating(false);
    }
  }

  function retryLoad() {
    setLoading(true);
    setReloadKey((value) => value + 1);
  }

  return (
    <div className="mx-auto max-w-[90rem] space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <p className="text-sm font-semibold text-primary">{t.brand}</p>
          <h1 className="text-3xl font-bold tracking-tight">{t.productCatalog}</h1>
          <p className="text-sm text-muted-foreground">{t.productsDescription}</p>
        </div>
        <Button type="button" className="min-h-11 gap-2 self-start sm:self-auto" onClick={startCreate}>
          <Plus size={18} />{t.addProduct}
        </Button>
      </header>

      {notice && (
        <div role={notice.type === "error" ? "alert" : "status"} className={`flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm ${
          notice.type === "error" ? "bg-red-500/10 text-red-700 dark:text-red-300" : "bg-blue-500/10 text-blue-800 dark:text-blue-200"
        }`}>
          <span>{notice.message}</span>
          <button type="button" className="font-semibold" onClick={() => setNotice(null)} aria-label={t.closeDialog}>×</button>
        </div>
      )}

      <Card className="rounded-2xl p-4 sm:p-5">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(15rem,1.5fr)_repeat(4,minmax(9rem,1fr))_auto]">
          <label className="relative min-w-0 sm:col-span-2 xl:col-span-1">
            <span className="sr-only">{t.searchProducts}</span>
            <Search size={17} className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t.searchProducts}
              className="h-11 w-full rounded-xl border bg-background ps-10 pe-3 text-sm"
            />
          </label>
          <label className="grid min-w-0 gap-1 text-xs text-muted-foreground">
            <span>{t.filterCategory}</span>
            <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)} className="h-11 min-w-0 rounded-xl border bg-background px-3 text-sm text-foreground">
              <option value="all">{t.allCategories}</option>
              {categories.map((category) => <option key={category.id} value={category.id}>{language === "ar" ? category.nameAr : category.name}</option>)}
            </select>
          </label>
          <label className="grid min-w-0 gap-1 text-xs text-muted-foreground">
            <span>{t.filterStatus}</span>
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="h-11 min-w-0 rounded-xl border bg-background px-3 text-sm text-foreground">
              <option value="active">{t.active}</option><option value="inactive">{t.inactive}</option><option value="all">{t.allStatuses}</option>
            </select>
          </label>
          <label className="grid min-w-0 gap-1 text-xs text-muted-foreground">
            <span>{t.filterStock}</span>
            <select value={stockFilter} onChange={(event) => setStockFilter(event.target.value)} className="h-11 min-w-0 rounded-xl border bg-background px-3 text-sm text-foreground">
              <option value="all">{t.allStock}</option><option value="available">{t.inStock}</option><option value="low">{t.lowStock}</option><option value="out">{t.outOfStock}</option>
            </select>
          </label>
          <label className="grid min-w-0 gap-1 text-xs text-muted-foreground">
            <span>{t.sortBy}</span>
            <select value={sort} onChange={(event) => setSort(event.target.value)} className="h-11 min-w-0 rounded-xl border bg-background px-3 text-sm text-foreground">
              <option value="newest">{t.newest}</option><option value="oldest">{t.oldest}</option><option value="name">{t.nameAZ}</option><option value="quantity">{t.quantityLowHigh}</option><option value="price">{t.priceLowHigh}</option>
            </select>
          </label>
          <div className="flex items-end gap-1">
            <Button type="button" variant={view === "table" ? "secondary" : "outline"} size="icon" className="size-11" aria-label={t.tableView} aria-pressed={view === "table"} onClick={() => setView("table")}><List size={18} /></Button>
            <Button type="button" variant={view === "cards" ? "secondary" : "outline"} size="icon" className="size-11" aria-label={t.cardView} aria-pressed={view === "cards"} onClick={() => setView("cards")}><LayoutGrid size={18} /></Button>
          </div>
        </div>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground"><strong className="text-foreground">{visibleProducts.length}</strong> {t.productCount}</p>
        <Button type="button" variant="ghost" size="sm" className="min-h-10 gap-2" onClick={retryLoad} disabled={loading}>
          <RotateCw size={15} />{t.retry}
        </Button>
      </div>

      {loadError ? (
        <Card className="grid justify-items-center gap-3 rounded-2xl p-8 text-center">
          <p role="alert" className="text-sm text-red-700 dark:text-red-300">{loadError}</p>
          <Button type="button" variant="outline" className="min-h-11" onClick={retryLoad}>{t.retry}</Button>
        </Card>
      ) : loading ? (
        <div aria-label={t.loadingProducts} aria-busy="true" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, index) => <div key={index} className="h-40 animate-pulse rounded-2xl bg-muted" />)}
        </div>
      ) : !visibleProducts.length ? (
        <Card className="grid justify-items-center gap-2 rounded-2xl p-10 text-center">
          <span className="grid size-12 place-items-center rounded-2xl bg-muted text-muted-foreground"><Package size={23} /></span>
          <h2 className="mt-2 font-semibold">{t.noProducts}</h2>
          <p className="max-w-sm text-sm text-muted-foreground">{t.noProductsDescription}</p>
        </Card>
      ) : view === "cards" ? (
        <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visibleProducts.map((product) => (
            <ProductCard key={product.id} product={product} language={language} t={t} onDetails={setDetailsProduct} onEdit={startEdit} onDeactivate={requestDeactivation} />
          ))}
        </div>
      ) : (
        <Card className="overflow-hidden rounded-2xl">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-start text-sm">
              <thead className="bg-muted/70 text-xs text-muted-foreground">
                <tr>
                  {[t.productName, t.sku, t.barcode, t.category, t.stockQuantity, t.sellingPrice, t.productStatus, t.actions].map((heading) => <th key={heading} scope="col" className="px-4 py-3 font-semibold">{heading}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y">
                {visibleProducts.map((product) => (
                  <tr key={product.id} className="hover:bg-muted/30">
                    <td className="max-w-56 px-4 py-3">
                      <button type="button" onClick={() => setDetailsProduct(product)} className="max-w-full truncate text-start font-semibold hover:text-primary">{language === "ar" ? product.nameAr : product.name}</button>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs" dir="ltr">{product.sku}</td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs" dir="ltr">{product.barcode || "—"}</td>
                    <td className="max-w-40 truncate px-4 py-3">{language === "ar" ? product.category?.nameAr : product.category?.name}</td>
                    <td className="px-4 py-3"><span className="font-semibold">{product.stockQuantity}</span><span className="ms-2"><StockStatus quantity={product.stockQuantity} compact /></span></td>
                    <td className="whitespace-nowrap px-4 py-3 font-semibold">{formatCurrency(product.priceMinor, language)}</td>
                    <td className="px-4 py-3"><ProductStatus active={product.isActive} /></td>
                    <td className="px-4 py-2"><ProductActions product={product} onDetails={setDetailsProduct} onEdit={startEdit} onDeactivate={requestDeactivation} t={t} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {formOpen && (
        <ProductFormModal
          key={editingProduct?.id ?? "new-product"}
          product={editingProduct}
          categories={categories}
          onClose={() => setFormOpen(false)}
          onSaved={saved}
        />
      )}
      <ProductDetailsModal
        product={detailsProduct}
        onClose={() => setDetailsProduct(null)}
        onEdit={() => startEdit(detailsProduct)}
        onDeactivate={() => detailsProduct && requestDeactivation(detailsProduct)}
      />
      <DeactivateProductModal
        product={deactivationTarget}
        busy={deactivating}
        onClose={() => setDeactivationTarget(null)}
        onConfirm={deactivateProduct}
      />
    </div>
  );
}
