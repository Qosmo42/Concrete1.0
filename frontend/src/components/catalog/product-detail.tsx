"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft,
  MessageSquare,
  Minus,
  PackageCheck,
  PackageX,
  Plus,
  ShoppingBag,
  Store,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, api } from "@/lib/api";
import {
  MAX_CART_QUANTITY,
  canOptimizeImage,
  formatPrice,
  outlineLinkButtonClass,
} from "@/lib/catalog";
import type { Product } from "@/types/api";
import { StarRating } from "./star-rating";
import { StockBadge } from "./stock-badge";
import { CartNoticeToast, useAddToCart } from "./use-add-to-cart";

type LoadState =
  | { status: "loading" }
  | { status: "ready"; product: Product }
  | { status: "not-found" }
  | { status: "error"; message: string };

const backLinkClass =
  "inline-flex items-center gap-1.5 rounded-sm text-sm text-[var(--ink-secondary)] transition-colors duration-150 hover:text-[var(--ink-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]";

export function ProductDetail({ id }: { id: string }) {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });

    api
      .get<Product>(`/products/${encodeURIComponent(id)}`, {
        signal: controller.signal,
        skipAuth: true,
      })
      .then((product) => setState({ status: "ready", product }))
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 404) {
          setState({ status: "not-found" });
        } else {
          setState({
            status: "error",
            message: err instanceof Error ? err.message : "Could not load product.",
          });
        }
      });

    return () => controller.abort();
  }, [id, reloadKey]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Link href="/products" className={backLinkClass}>
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to catalog
      </Link>

      <div className="mt-6">
        {state.status === "loading" && <ProductDetailSkeleton />}
        {state.status === "ready" && <ProductDetailBody product={state.product} />}
        {state.status === "not-found" && (
          <Card className="flex flex-col items-center gap-3 px-6 py-20 text-center">
            <PackageX className="h-8 w-8 text-[var(--ink-secondary)]" aria-hidden="true" />
            <h1 className="text-xl font-semibold text-[var(--ink-primary)]">
              Product not found
            </h1>
            <p className="max-w-sm text-sm text-[var(--ink-secondary)]">
              This product may have been removed or the link is incorrect.
            </p>
            <Link href="/products" className={`${outlineLinkButtonClass} h-10 px-4`}>
              Browse the catalog
            </Link>
          </Card>
        )}
        {state.status === "error" && (
          <Card className="flex flex-col items-center gap-3 px-6 py-20 text-center">
            <h1 className="text-base font-semibold text-[var(--ink-primary)]">
              Could not load this product
            </h1>
            <p className="text-sm text-[var(--ink-secondary)]">{state.message}</p>
            <Button variant="outline" onClick={() => setReloadKey((k) => k + 1)}>
              Try again
            </Button>
          </Card>
        )}
      </div>
    </div>
  );
}

function ProductDetailBody({ product }: { product: Product }) {
  const { addToCart, pendingId, notice, dismissNotice } = useAddToCart();
  const maxQuantity = Math.max(1, Math.min(product.stock, MAX_CART_QUANTITY));
  const [quantity, setQuantity] = useState(1);
  const outOfStock = product.stock <= 0;
  const isAdding = pendingId === product.id;

  const setClampedQuantity = (value: number) => {
    if (!Number.isFinite(value)) return;
    setQuantity(Math.min(maxQuantity, Math.max(1, Math.round(value))));
  };

  return (
    <div className="grid gap-8 lg:grid-cols-2 lg:gap-12">
      <div className="relative aspect-[4/3] overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
        <Image
          src={product.imageUrl}
          alt={product.title}
          fill
          priority
          sizes="(min-width: 1280px) 600px, (min-width: 1024px) 50vw, 100vw"
          unoptimized={!canOptimizeImage(product.imageUrl)}
          className="object-cover"
        />
      </div>

      <div className="flex flex-col gap-6">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">{product.category}</Badge>
            <StockBadge stock={product.stock} />
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-[var(--ink-primary)]">
            {product.title}
          </h1>
          <StarRating rating={product.rating} reviewCount={product.reviewCount} />
        </div>

        <div className="flex items-baseline justify-between gap-4 border-y border-[var(--border-hairline)] py-4">
          <p className="font-mono text-3xl font-semibold tabular-nums text-[var(--ink-primary)]">
            {formatPrice(product.price)}
          </p>
          <p className="flex items-center gap-1.5 text-sm text-[var(--ink-secondary)]">
            <PackageCheck className="h-4 w-4" aria-hidden="true" />
            <span className="font-mono tabular-nums">{product.stock}</span> in stock
          </p>
        </div>

        <p className="whitespace-pre-line text-sm leading-6 text-[var(--ink-secondary)]">
          {product.description}
        </p>

        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="pdp-quantity">Quantity</Label>
            <div className="flex items-center">
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-10 w-10 rounded-r-none"
                aria-label="Decrease quantity"
                disabled={outOfStock || quantity <= 1}
                onClick={() => setClampedQuantity(quantity - 1)}
              >
                <Minus className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Input
                id="pdp-quantity"
                type="number"
                inputMode="numeric"
                min={1}
                max={maxQuantity}
                value={quantity}
                disabled={outOfStock}
                onChange={(e) => setClampedQuantity(Number(e.target.value))}
                className="w-16 rounded-none border-x-0 text-center font-mono tabular-nums"
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-10 w-10 rounded-l-none"
                aria-label="Increase quantity"
                disabled={outOfStock || quantity >= maxQuantity}
                onClick={() => setClampedQuantity(quantity + 1)}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>

          <Button
            type="button"
            size="lg"
            className="flex-1 sm:flex-none"
            disabled={outOfStock || isAdding}
            onClick={() => void addToCart(product, quantity)}
          >
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            {isAdding ? "Adding…" : outOfStock ? "Sold out" : "Add to Cart"}
          </Button>

          <Link
            href={`/messages?room=product-${product.id}`}
            className={`${outlineLinkButtonClass} h-11 px-6`}
          >
            <MessageSquare className="h-4 w-4" aria-hidden="true" />
            Message Seller
          </Link>
        </div>

        {product.seller && (
          <Card className="flex items-center gap-3 p-4">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[var(--bg-subtle)]">
              <Store className="h-4 w-4 text-[var(--ink-secondary)]" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-xs uppercase tracking-wider text-[var(--ink-secondary)]">
                Sold by
              </p>
              <p className="truncate text-sm font-semibold text-[var(--ink-primary)]">
                {product.seller.name}
              </p>
              <p className="truncate text-xs text-[var(--ink-secondary)]">
                {product.seller.email}
              </p>
            </div>
          </Card>
        )}
      </div>

      <CartNoticeToast notice={notice} onDismiss={dismissNotice} />
    </div>
  );
}

function ProductDetailSkeleton() {
  return (
    <div className="grid gap-8 lg:grid-cols-2 lg:gap-12" aria-busy="true" aria-label="Loading product">
      <Skeleton className="aspect-[4/3] w-full rounded-lg" />
      <div className="flex flex-col gap-6">
        <div className="space-y-3">
          <div className="flex gap-2">
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-5 w-16" />
          </div>
          <Skeleton className="h-9 w-3/4" />
          <Skeleton className="h-4 w-32" />
        </div>
        <Skeleton className="h-[4.5rem] w-full" />
        <div className="space-y-2">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
        <div className="flex gap-3">
          <Skeleton className="h-[3.875rem] w-32" />
          <Skeleton className="mt-auto h-11 w-40" />
          <Skeleton className="mt-auto h-11 w-40" />
        </div>
        <Skeleton className="h-[4.5rem] w-full" />
      </div>
    </div>
  );
}
