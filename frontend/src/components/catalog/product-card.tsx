import Image from "next/image";
import Link from "next/link";
import { ShoppingBag } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  canOptimizeImage,
  formatPrice,
  outlineLinkButtonClass,
} from "@/lib/catalog";
import type { Product } from "@/types/api";
import { StarRating } from "./star-rating";
import { StockBadge } from "./stock-badge";

const CARD_IMAGE_SIZES = "(min-width: 1280px) 320px, (min-width: 640px) 50vw, 100vw";

interface ProductCardProps {
  product: Product;
  priority?: boolean;
  isAdding: boolean;
  onAddToCart: (product: Product) => void;
}

export function ProductCard({
  product,
  priority = false,
  isAdding,
  onAddToCart,
}: ProductCardProps) {
  const href = `/products/${product.id}`;
  const outOfStock = product.stock <= 0;

  return (
    <Card className="flex flex-col overflow-hidden transition-colors duration-150 hover:border-[var(--ink-secondary)]">
      <Link
        href={href}
        tabIndex={-1}
        aria-hidden="true"
        className="relative block aspect-[4/3] bg-[var(--bg-subtle)]"
      >
        <Image
          src={product.imageUrl}
          alt=""
          fill
          sizes={CARD_IMAGE_SIZES}
          priority={priority}
          unoptimized={!canOptimizeImage(product.imageUrl)}
          className="object-cover"
        />
      </Link>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <Badge variant="secondary">{product.category}</Badge>
          <StockBadge stock={product.stock} />
        </div>

        <h3 className="line-clamp-2 min-h-[2.5rem] text-sm font-semibold leading-5 text-[var(--ink-primary)]">
          <Link
            href={href}
            className="rounded-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
          >
            {product.title}
          </Link>
        </h3>

        <StarRating rating={product.rating} reviewCount={product.reviewCount} />

        <p className="mt-auto font-mono text-lg font-semibold tabular-nums text-[var(--ink-primary)]">
          {formatPrice(product.price)}
        </p>

        <div className="grid grid-cols-2 gap-2">
          <Link href={href} className={`${outlineLinkButtonClass} h-9 px-3`}>
            View Details
          </Link>
          <Button
            type="button"
            size="sm"
            className="h-9"
            disabled={outOfStock || isAdding}
            onClick={() => onAddToCart(product)}
            aria-label={`Add ${product.title} to cart`}
          >
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            {isAdding ? "Adding…" : outOfStock ? "Sold out" : "Add to Cart"}
          </Button>
        </div>
      </div>
    </Card>
  );
}

/** Mirrors ProductCard's box model exactly so swapping in real cards causes zero layout shift. */
export function ProductCardSkeleton() {
  return (
    <Card className="flex flex-col overflow-hidden" aria-hidden="true">
      <Skeleton className="aspect-[4/3] w-full rounded-none" />
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-center justify-between">
          <Skeleton className="h-5 w-20" />
          <Skeleton className="h-5 w-16" />
        </div>
        <div className="min-h-[2.5rem] space-y-2">
          <Skeleton className="h-4 w-11/12" />
          <Skeleton className="h-4 w-2/3" />
        </div>
        <Skeleton className="h-4 w-28" />
        <Skeleton className="mt-auto h-7 w-24" />
        <div className="grid grid-cols-2 gap-2">
          <Skeleton className="h-9" />
          <Skeleton className="h-9" />
        </div>
      </div>
    </Card>
  );
}
