"use client";

import React, { useMemo } from "react";
import Image from "next/image";
import {
  ArrowRight,
  Minus,
  Package,
  Plus,
  ShoppingBag,
  Trash,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useCart } from "@/context/cart-context";
import { BOX_CONFIGS, formatIDR, MENU_ITEMS } from "@/data/menu";

export function CartSheet() {
  const {
    lines,
    totalItems,
    subtotal,
    boxSavings,
    cartOpen,
    setCartOpen,
    setCheckoutOpen,
    updateSingleQty,
    updateBoxQty,
    removeItem,
  } = useCart();

  const itemMap = useMemo(
    () => new Map(MENU_ITEMS.map((item) => [item.id, item])),
    []
  );

  const handleProceedCheckout = () => {
    setCartOpen(false);
    setCheckoutOpen(true);
  };

  return (
    <Sheet open={cartOpen} onOpenChange={setCartOpen}>
      <SheetContent side="right" className="flex flex-col p-0">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <span>Keranjang Belanja</span>
            <span className="rounded-full bg-surface px-2.5 py-0.5 font-mono text-xs font-semibold text-foreground tabular-nums">
              {totalItems}
            </span>
          </SheetTitle>
          <SheetDescription>
            Periksa pilihan donat satuan, kotak custom, dan minuman Anda.
          </SheetDescription>
        </SheetHeader>

        {lines.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
            <div className="inline-flex size-14 items-center justify-center rounded-full bg-surface text-muted-foreground">
              <ShoppingBag size={26} weight="regular" aria-hidden="true" />
            </div>
            <p className="mt-4 font-display text-lg font-semibold text-foreground">
              Keranjang masih kosong
            </p>
            <p className="mt-1.5 max-w-xs text-sm text-muted-foreground">
              Pilih donat favorit secara satuan atau susun kotak isi 6 dan 12
              dengan harga lebih hemat.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2.5">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setCartOpen(false);
                  document.getElementById("menu")?.scrollIntoView();
                }}
              >
                Lihat Menu
              </Button>
              <Button
                type="button"
                onClick={() => {
                  setCartOpen(false);
                  document.getElementById("box-builder")?.scrollIntoView();
                }}
              >
                Susun Box
              </Button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {lines.map((line) => {
                if (line.kind === "single") {
                  const item = itemMap.get(line.menuItemId);
                  if (!item) return null;

                  return (
                    <div
                      key={line.key}
                      className="flex gap-3.5 rounded-2xl border border-border bg-surface/50 p-3.5"
                    >
                      <div className="relative size-18 shrink-0 overflow-hidden rounded-xl bg-surface">
                        <Image
                          src={item.image}
                          alt={item.name}
                          fill
                          sizes="72px"
                          className="object-cover"
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h4 className="font-display text-sm font-semibold text-foreground">
                              {item.name}
                            </h4>
                            <p className="font-mono text-xs text-muted-foreground tabular-nums">
                              {formatIDR(item.price)}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeItem(line.key)}
                            aria-label={`Hapus ${item.name} dari keranjang`}
                            className="rounded-full p-1 text-muted-foreground transition-colors hover:bg-surface hover:text-destructive"
                          >
                            <Trash size={15} weight="regular" aria-hidden="true" />
                          </button>
                        </div>

                        <div className="mt-3 flex items-center justify-between">
                          <div className="inline-flex items-center rounded-full border border-border bg-card px-1 py-0.5">
                            <button
                              type="button"
                              onClick={() =>
                                updateSingleQty(item.id, line.quantity - 1)
                              }
                              aria-label={`Kurangi jumlah ${item.name}`}
                              className="inline-flex size-6 items-center justify-center rounded-full text-foreground hover:bg-surface"
                            >
                              <Minus size={12} weight="bold" aria-hidden="true" />
                            </button>
                            <span className="w-7 text-center font-mono text-xs font-semibold tabular-nums">
                              {line.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                updateSingleQty(item.id, line.quantity + 1)
                              }
                              aria-label={`Tambah jumlah ${item.name}`}
                              className="inline-flex size-6 items-center justify-center rounded-full text-foreground hover:bg-surface"
                            >
                              <Plus size={12} weight="bold" aria-hidden="true" />
                            </button>
                          </div>

                          <span className="font-mono text-sm font-semibold text-foreground tabular-nums">
                            {formatIDR(item.price * line.quantity)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                }

                const config = BOX_CONFIGS[line.boxId];
                const flavorSummary = Object.entries(line.items)
                  .map(([id, qty]) => {
                    const found = itemMap.get(id);
                    return found ? `${qty}x ${found.name}` : null;
                  })
                  .filter(Boolean)
                  .join(", ");

                return (
                  <div
                    key={line.key}
                    className="rounded-2xl border border-border bg-surface/50 p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-primary-text">
                          <Package size={20} weight="fill" aria-hidden="true" />
                        </div>
                        <div>
                          <h4 className="font-display text-sm font-semibold text-foreground">
                            {config.label} (Custom)
                          </h4>
                          <p className="font-mono text-xs text-muted-foreground tabular-nums">
                            {formatIDR(line.unitPrice)} / kotak
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => removeItem(line.key)}
                        aria-label={`Hapus ${config.label} dari keranjang`}
                        className="rounded-full p-1 text-muted-foreground transition-colors hover:bg-surface hover:text-destructive"
                      >
                        <Trash size={15} weight="regular" aria-hidden="true" />
                      </button>
                    </div>

                    <p className="mt-2.5 text-xs leading-relaxed text-muted-foreground">
                      {flavorSummary}
                    </p>

                    <div className="mt-3 flex items-center justify-between border-t border-border pt-3">
                      <div className="inline-flex items-center rounded-full border border-border bg-card px-1 py-0.5">
                        <button
                          type="button"
                          onClick={() =>
                            updateBoxQty(line.key, line.quantity - 1)
                          }
                          aria-label={`Kurangi jumlah ${config.label}`}
                          className="inline-flex size-6 items-center justify-center rounded-full text-foreground hover:bg-surface"
                        >
                          <Minus size={12} weight="bold" aria-hidden="true" />
                        </button>
                        <span className="w-7 text-center font-mono text-xs font-semibold tabular-nums">
                          {line.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateBoxQty(line.key, line.quantity + 1)
                          }
                          aria-label={`Tambah jumlah ${config.label}`}
                          className="inline-flex size-6 items-center justify-center rounded-full text-foreground hover:bg-surface"
                        >
                          <Plus size={12} weight="bold" aria-hidden="true" />
                        </button>
                      </div>

                      <span className="font-mono text-sm font-semibold text-foreground tabular-nums">
                        {formatIDR(line.unitPrice * line.quantity)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <SheetFooter className="bg-card">
              <div className="w-full space-y-2">
                {boxSavings > 0 && (
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">
                      Total hemat paket kotak
                    </span>
                    <span className="font-mono font-semibold text-primary-text tabular-nums">
                      -{formatIDR(boxSavings)}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-muted-foreground">
                    Subtotal pesanan
                  </span>
                  <span className="font-mono text-lg font-bold text-foreground tabular-nums">
                    {formatIDR(subtotal)}
                  </span>
                </div>

                <Button
                  type="button"
                  size="lg"
                  className="mt-2 w-full"
                  onClick={handleProceedCheckout}
                >
                  <span>Lanjut ke Pembayaran</span>
                  <ArrowRight size={17} weight="bold" aria-hidden="true" />
                </Button>
              </div>
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
