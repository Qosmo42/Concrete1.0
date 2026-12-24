"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import { Circle, Minus, Plus, ShoppingBag } from "@phosphor-icons/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useCart } from "@/context/cart-context";
import { formatIDR, getSweetnessLabel, type MenuItem } from "@/data/menu";

interface ProductDetailDialogProps {
  item: MenuItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ProductDetailDialog({
  item,
  open,
  onOpenChange,
}: ProductDetailDialogProps) {
  const { addSingle } = useCart();
  const [qty, setQty] = useState(1);

  useEffect(() => {
    if (open) setQty(1);
  }, [open, item?.id]);

  if (!item) return null;

  const handleAdd = () => {
    addSingle(item.id, qty);
    toast.success(`${qty}x ${item.name} ditambahkan ke keranjang`);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl p-0 overflow-hidden gap-0">
        <div className="relative aspect-[4/3] w-full bg-surface">
          <Image
            src={item.image}
            alt={item.name}
            fill
            sizes="(max-width: 640px) 100vw, 560px"
            className="object-cover"
          />
        </div>

        <div className="p-6 space-y-5">
          <DialogHeader className="pr-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                {item.categoryLabel}
              </span>
              {item.isFavorite && (
                <Badge
                  variant="secondary"
                  className="bg-accent-soft text-primary-text"
                >
                  Favorit
                </Badge>
              )}
            </div>
            <div className="flex items-baseline justify-between gap-4 pt-1">
              <DialogTitle className="text-xl font-bold">{item.name}</DialogTitle>
              <span className="font-mono text-base font-semibold text-foreground tabular-nums shrink-0">
                {formatIDR(item.price)}
              </span>
            </div>
            <DialogDescription className="pt-1 leading-relaxed text-muted-foreground">
              {item.description}
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-1 gap-4 rounded-xl border border-border bg-surface/60 p-4 sm:grid-cols-2">
            <div>
              <p className="text-xs font-medium text-muted-foreground">
                Tingkat Kemananisan
              </p>
              <div className="mt-1.5 flex items-center gap-2">
                <div className="flex items-center gap-1" aria-hidden="true">
                  {[1, 2, 3].map((step) => (
                    <Circle
                      key={step}
                      size={12}
                      weight={step <= item.sweetness ? "fill" : "regular"}
                      className={
                        step <= item.sweetness
                          ? "text-primary-text"
                          : "text-muted-foreground/45"
                      }
                    />
                  ))}
                </div>
                <span className="text-xs font-semibold text-foreground">
                  {getSweetnessLabel(item.sweetness)}
                </span>
              </div>
            </div>

            <div>
              <p className="text-xs font-medium text-muted-foreground">
                Alergen Utama
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {item.allergens.map((allergen) => (
                  <span
                    key={allergen}
                    className="rounded-full border border-border bg-card px-2.5 py-0.5 text-xs font-medium text-foreground"
                  >
                    {allergen}
                  </span>
                ))}
                {item.nutFree && (
                  <span className="rounded-full border border-border bg-card px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                    Bebas Kacang
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="inline-flex items-center justify-between gap-2 rounded-full border border-border bg-surface px-2 py-1 sm:justify-start">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                aria-label="Kurangi jumlah"
                disabled={qty <= 1}
              >
                <Minus size={14} weight="bold" aria-hidden="true" />
              </Button>
              <span className="w-8 text-center font-mono text-sm font-semibold tabular-nums">
                {qty}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setQty((q) => q + 1)}
                aria-label="Tambah jumlah"
              >
                <Plus size={14} weight="bold" aria-hidden="true" />
              </Button>
            </div>

            <Button
              type="button"
              size="lg"
              onClick={handleAdd}
              className="flex-1"
            >
              <ShoppingBag size={18} weight="regular" aria-hidden="true" />
              <span>Tambah - {formatIDR(item.price * qty)}</span>
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
