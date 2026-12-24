"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Barcode, Minus, Package, Plus, Search, ShoppingBag, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Modal } from "@/components/shared/modal";
import { CheckoutModal } from "@/components/pos/checkout-modal";
import { StockStatus } from "@/components/products/product-status";
import { useCart } from "@/context/cart-context";
import { usePreferences } from "@/hooks/use-preferences";
import { formatCurrency, parseMinorUnits } from "@/lib/currency";
import { calculateCartTotals, parsePercentageBasisPoints } from "@/lib/financial";

function ProductTile({ product, language, onAdd, t }) {
  const name = language === "ar" ? product.nameAr : product.name;
  const disabled = !product.isActive || product.stockQuantity < 1;
  return (
    <Card className="flex min-w-0 flex-col overflow-hidden rounded-2xl transition-colors hover:border-primary/40">
      <div className="flex min-w-0 items-start gap-3 p-3 sm:p-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
          <Package size={19} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 min-h-10 text-sm font-semibold leading-5">{name}</p>
          <p className="mt-1 truncate text-[11px] text-muted-foreground" dir="ltr">{product.sku}</p>
        </div>
      </div>
      <div className="mt-auto space-y-3 px-3 pb-3 sm:px-4 sm:pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold text-primary">{formatCurrency(product.priceMinor, language)}</span>
          <StockStatus quantity={product.stockQuantity} compact />
        </div>
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="truncate">{language === "ar" ? product.category?.nameAr : product.category?.name}</span>
          <span className="shrink-0">{product.stockQuantity} {t.available}</span>
        </div>
        <Button
          type="button"
          className="min-h-11 w-full gap-2"
          disabled={disabled}
          aria-label={`${t.addToCart}: ${name}`}
          onClick={() => onAdd(product)}
        >
          <Plus size={17} />{t.addToCart}
        </Button>
      </div>
    </Card>
  );
}

function CartLine({ item, language, onIncrease, onDecrease, onQuantity, onRemove, t }) {
  const [quantityError, setQuantityError] = useState(false);
  const name = language === "ar" ? item.nameAr : item.name;
  const lineTotal = item.unitPriceMinor * item.quantity;

  function commitQuantity(event) {
    const raw = event.currentTarget.value.trim();
    const quantity = /^\d+$/.test(raw) ? Number(raw) : Number.NaN;
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > item.availableStock) {
      event.currentTarget.value = String(item.quantity);
      setQuantityError(true);
      return;
    }
    setQuantityError(false);
    onQuantity(item.productId, quantity);
  }

  return (
    <li className="space-y-2 border-b py-3 last:border-0">
      <div className="flex min-w-0 items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="break-words text-sm font-semibold">{name}</p>
          <p className="mt-0.5 truncate text-xs text-muted-foreground" dir="ltr">{item.sku}</p>
        </div>
        <Button type="button" variant="ghost" size="icon" className="size-9 shrink-0 text-muted-foreground hover:text-destructive" aria-label={`${t.removeItem}: ${name}`} onClick={() => onRemove(item.productId)}>
          <X size={17} />
        </Button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="text-xs text-muted-foreground">{formatCurrency(item.unitPriceMinor, language)}</span>
          <div className="flex items-center rounded-lg border">
            <Button type="button" variant="ghost" size="icon" className="size-9" aria-label={`${t.decreaseQuantity}: ${name}`} disabled={item.quantity <= 1} onClick={() => onDecrease(item.productId)}>
              <Minus size={15} />
            </Button>
            <input
              key={`${item.productId}-${item.quantity}`}
              type="text"
              inputMode="numeric"
              dir="ltr"
              aria-label={`${t.stockQuantity}: ${name}`}
              aria-invalid={quantityError}
              aria-describedby={quantityError ? `quantity-error-${item.productId}` : undefined}
              defaultValue={item.quantity}
              onBlur={commitQuantity}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
              }}
              className="h-9 w-12 border-x bg-background text-center text-sm font-semibold"
            />
            <Button type="button" variant="ghost" size="icon" className="size-9" aria-label={`${t.increaseQuantity}: ${name}`} disabled={item.quantity >= item.availableStock} onClick={() => onIncrease(item.productId)}>
              <Plus size={15} />
            </Button>
          </div>
        </div>
        <span className="font-bold">{formatCurrency(lineTotal, language)}</span>
      </div>
      {quantityError && <p id={`quantity-error-${item.productId}`} role="alert" className="text-xs text-red-700 dark:text-red-300">{t.quantityInvalid}</p>}
    </li>
  );
}

export default function PosWorkspace() {
  const router = useRouter();
  const { t, language } = usePreferences();
  const { items, addProduct, increase, decrease, setQuantity, removeProduct, clearCart, reconcileStock } = useCart();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [query, setQuery] = useState("");
  const [categoryId, setCategoryId] = useState("all");
  const [discountType, setDiscountType] = useState("NONE");
  const [discountInput, setDiscountInput] = useState("");
  const [discountTouched, setDiscountTouched] = useState(false);
  const [notice, setNotice] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const searchRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [productResponse, categoryResponse] = await Promise.all([
          fetch("/api/products?status=active&limit=250", { cache: "no-store" }),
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
          reconcileStock(productResult.products);
        }
      } catch {
        if (!cancelled) setLoadError(t.productsLoadFailure);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    searchRef.current?.focus();
    return () => { cancelled = true; };
  }, [reconcileStock, t.productsLoadFailure]);

  const visibleProducts = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase(language === "ar" ? "ar-PS" : "en-IL");
    return products.filter((product) => {
      if (categoryId !== "all" && product.categoryId !== categoryId) return false;
      if (!needle) return true;
      return [product.name, product.nameAr, product.sku, product.barcode]
        .filter(Boolean)
        .some((value) => value.toLocaleLowerCase(language === "ar" ? "ar-PS" : "en-IL").includes(needle));
    });
  }, [products, query, categoryId, language]);

  let discount = { type: "NONE", value: 0 };
  let discountError = false;
  if (discountType === "AMOUNT" && discountInput.trim()) {
    const value = parseMinorUnits(discountInput);
    if (value === null) discountError = true;
    else discount = { type: "AMOUNT", value };
  } else if (discountType === "PERCENTAGE" && discountInput.trim()) {
    const value = parsePercentageBasisPoints(discountInput);
    if (value === null) discountError = true;
    else discount = { type: "PERCENTAGE", value };
  }

  let totals;
  try {
    totals = calculateCartTotals(items, discount);
    if (discount.type === "AMOUNT" && discount.value > totals.subtotalMinor) discountError = true;
  } catch {
    discountError = true;
    totals = calculateCartTotals(items);
  }

  function addScannedProduct(product) {
    if (product.stockQuantity < 1) {
      setNotice(t.outOfStock);
      return;
    }
    addProduct(product);
    setQuery("");
    setNotice("");
    searchRef.current?.focus();
  }

  function scanLookup(event) {
    if (event.key !== "Enter") return;
    const code = query.trim().toLocaleUpperCase();
    if (!code) return;
    const product = products.find((candidate) =>
      candidate.sku.toLocaleUpperCase() === code || candidate.barcode === query.trim(),
    );
    if (product) addScannedProduct(product);
  }

  function changeDiscountType(event) {
    setDiscountType(event.target.value);
    setDiscountInput("");
    setDiscountTouched(false);
  }

  function confirmCartClear() {
    clearCart();
    setDiscountType("NONE");
    setDiscountInput("");
    setDiscountTouched(false);
    setConfirmClear(false);
    setNotice(t.cartCleared);
  }

  async function refreshCatalog() {
    const response = await fetch("/api/products?status=active&limit=250", { cache: "no-store" });
    if (!response.ok) throw new Error(t.productsLoadFailure);
    const result = await response.json();
    setProducts(result.products);
    reconcileStock(result.products);
  }

  async function completeSale(sale) {
    clearCart();
    setDiscountType("NONE");
    setDiscountInput("");
    setDiscountTouched(false);
    setCheckoutOpen(false);
    let stockRefreshFailed = false;
    try {
      await refreshCatalog();
    } catch {
      stockRefreshFailed = true;
    }
    router.push(`/invoices/${encodeURIComponent(sale.id)}?completed=1${stockRefreshFailed ? "&refresh=failed" : ""}`);
  }

  return (
    <div className="mx-auto max-w-[96rem] space-y-5">
      <header className="space-y-2">
        <p className="text-sm font-semibold text-primary">{t.brand}</p>
        <h1 className="text-3xl font-bold tracking-tight">{t.pointOfSale}</h1>
        <p className="text-sm text-muted-foreground">{t.scannerHint}</p>
      </header>

      <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(21rem,0.9fr)] lg:items-start">
        <section aria-label={t.productCatalog} className="min-w-0 space-y-4">
          <Card className="space-y-4 rounded-2xl p-4 sm:p-5">
            <label className="relative block">
              <span className="sr-only">{t.catalogSearch}</span>
              <Search size={18} className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <input
                ref={searchRef}
                type="search"
                autoComplete="off"
                value={query}
                onChange={(event) => { setQuery(event.target.value); setNotice(""); }}
                onKeyDown={scanLookup}
                placeholder={t.catalogSearch}
                className="h-12 w-full rounded-xl border bg-background ps-10 pe-3 text-sm"
              />
            </label>
            <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label={t.filterCatalogCategory}>
              <Button type="button" variant={categoryId === "all" ? "secondary" : "outline"} className="min-h-10 shrink-0 rounded-full" aria-pressed={categoryId === "all"} onClick={() => setCategoryId("all")}>{t.allCategories}</Button>
              {categories.map((category) => (
                <Button key={category.id} type="button" variant={categoryId === category.id ? "secondary" : "outline"} className="min-h-10 shrink-0 rounded-full" aria-pressed={categoryId === category.id} onClick={() => setCategoryId(category.id)}>
                  {language === "ar" ? category.nameAr : category.name}
                </Button>
              ))}
            </div>
          </Card>

          {notice && <p role="status" className="rounded-xl bg-blue-500/10 px-4 py-3 text-sm text-blue-800 dark:text-blue-200">{notice}</p>}
          {loadError ? (
            <Card className="grid justify-items-center gap-3 rounded-2xl p-8 text-center">
              <p role="alert" className="text-sm text-red-700 dark:text-red-300">{loadError}</p>
              <Button type="button" variant="outline" className="min-h-11" onClick={() => window.location.reload()}>{t.retry}</Button>
            </Card>
          ) : loading ? (
            <div aria-busy="true" aria-label={t.loadingProducts} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {Array.from({ length: 6 }, (_, index) => <div key={index} className="h-48 animate-pulse rounded-2xl bg-muted" />)}
            </div>
          ) : visibleProducts.length ? (
            <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {visibleProducts.map((product) => (
                <ProductTile key={product.id} product={product} language={language} onAdd={addScannedProduct} t={t} />
              ))}
            </div>
          ) : (
            <Card className="grid justify-items-center gap-2 rounded-2xl p-10 text-center">
              <span className="grid size-12 place-items-center rounded-2xl bg-muted text-muted-foreground"><Barcode size={23} /></span>
              <h2 className="mt-2 font-semibold">{t.noSellableProducts}</h2>
            </Card>
          )}
        </section>

        <Card className="min-w-0 rounded-2xl p-4 sm:p-5 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto">
          <div className="flex items-center justify-between gap-3 border-b pb-4">
            <div>
              <h2 className="text-lg font-bold">{t.cart}</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {totals.distinctProducts} {t.itemCount} · {totals.totalQuantity} {t.quantityCount}
              </p>
            </div>
            <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary"><ShoppingBag size={19} /></span>
          </div>

          {!items.length ? (
            <div className="grid justify-items-center gap-2 py-9 text-center">
              <span className="grid size-12 place-items-center rounded-2xl bg-muted text-muted-foreground"><Package size={22} /></span>
              <p className="font-semibold">{t.emptyCart}</p>
              <p className="text-sm text-muted-foreground">{t.emptyCartDescription}</p>
            </div>
          ) : (
            <ul className="divide-y-0" aria-label={t.cart}>
              {items.map((item) => (
                <CartLine
                  key={item.productId}
                  item={item}
                  language={language}
                  t={t}
                  onIncrease={increase}
                  onDecrease={decrease}
                  onQuantity={setQuantity}
                  onRemove={removeProduct}
                />
              ))}
            </ul>
          )}

          <div className="space-y-3 border-t pt-4">
            <label className="grid gap-1.5 text-sm font-medium">
              {t.discount}
              <select value={discountType} onChange={changeDiscountType} className="h-11 rounded-xl border bg-background px-3 font-normal">
                <option value="NONE">{t.noDiscount}</option>
                <option value="AMOUNT">{t.fixedDiscount}</option>
                <option value="PERCENTAGE">{t.percentageDiscount}</option>
              </select>
            </label>
            {discountType !== "NONE" && (
              <label className="grid gap-1.5 text-sm font-medium">
                {t.discountValue}
                <span className="relative">
                  <input
                    type="text"
                    inputMode="decimal"
                    dir="ltr"
                    value={discountInput}
                    onChange={(event) => { setDiscountInput(event.target.value); setDiscountTouched(true); }}
                    onBlur={() => setDiscountTouched(true)}
                    placeholder={discountType === "AMOUNT" ? "0.00" : "0.00"}
                    aria-invalid={Boolean(discountError && discountTouched)}
                    aria-describedby={discountError && discountTouched ? "discount-error" : undefined}
                    className="h-11 w-full rounded-xl border bg-background px-3 pe-10 text-start font-normal"
                  />
                  <span aria-hidden="true" className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                    {discountType === "AMOUNT" ? "₪" : "%"}
                  </span>
                </span>
                {discountError && discountTouched && <span id="discount-error" role="alert" className="text-xs font-normal text-red-700 dark:text-red-300">{t.discountInvalid}</span>}
              </label>
            )}
            <dl className="space-y-2 border-t pt-3 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{t.subtotal}</dt><dd className="font-medium">{formatCurrency(totals.subtotalMinor, language)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{t.discountAmount}</dt><dd className="font-medium">−{formatCurrency(totals.discountMinor, language)}</dd></div>
              <div className="flex justify-between gap-3 border-t pt-3 text-base"><dt className="font-bold">{t.grandTotal}</dt><dd className="font-bold text-primary">{formatCurrency(totals.grandTotalMinor, language)}</dd></div>
            </dl>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              <Button type="button" variant="outline" className="min-h-11 gap-2" disabled={!items.length} onClick={() => setConfirmClear(true)}>
                <Trash2 size={16} />{t.clearCart}
              </Button>
              <Button type="button" className="min-h-11" disabled={!items.length} onClick={() => setCheckoutOpen(true)}>{t.checkout}</Button>
            </div>
          </div>
        </Card>
      </div>

      <Modal open={confirmClear} title={t.clearCartConfirm} onClose={() => setConfirmClear(false)} size="max-w-md">
        <div className="space-y-4">
          <p className="text-sm leading-6 text-muted-foreground">{t.clearCartDescription}</p>
          <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" className="min-h-11" onClick={() => setConfirmClear(false)}>{t.cancel}</Button>
            <Button type="button" variant="destructive" className="min-h-11" onClick={confirmCartClear}>{t.clearCart}</Button>
          </div>
        </div>
      </Modal>
      <CheckoutModal
        open={checkoutOpen}
        items={items}
        totals={totals}
        discount={discount}
        discountInvalid={discountError}
        onClose={() => setCheckoutOpen(false)}
        onComplete={completeSale}
        onReviewPrices={refreshCatalog}
      />
    </div>
  );
}
