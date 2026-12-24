"use client";

import React, { useMemo, useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion } from "motion/react";
import { MagnifyingGlass, Minus, Plus, X } from "@phosphor-icons/react";
import { toast } from "sonner";
import {
  DOUGH_SPRING,
  POP_SPRING,
  TAB_SPRING,
} from "@/components/motion-primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ProductDetailDialog } from "@/components/product-detail-dialog";
import { useCart } from "@/context/cart-context";
import {
  formatIDR,
  MENU_CATEGORIES,
  MENU_ITEMS,
  type MenuCategory,
  type MenuItem,
} from "@/data/menu";
import { cn } from "cn";

export function MenuSection() {
  const { addSingle, getSingleQty, updateSingleQty } = useCart();

  const [category, setCategory] = useState<"semua" | MenuCategory>("semua");
  const [search, setSearch] = useState("");
  const [onlyNutFree, setOnlyNutFree] = useState(false);
  const [onlyLowSugar, setOnlyLowSugar] = useState(false);
  const [selectedItem, setSelectedItem] = useState<MenuItem | null>(null);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return MENU_ITEMS.filter((item) => {
      if (category !== "semua" && item.category !== category) return false;
      if (onlyNutFree && !item.nutFree) return false;
      if (onlyLowSugar && !item.lowSugar) return false;
      if (
        q &&
        !item.name.toLowerCase().includes(q) &&
        !item.shortDesc.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [category, search, onlyNutFree, onlyLowSugar]);

  const resetFilters = () => {
    setCategory("semua");
    setSearch("");
    setOnlyNutFree(false);
    setOnlyLowSugar(false);
  };

  return (
    <section id="menu" className="scroll-mt-20 py-20 md:py-28">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={DOUGH_SPRING}
          className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between"
        >
          <div className="max-w-xl">
            <h2 className="font-display text-3xl font-bold tracking-tight text-foreground sm:text-5xl">
              Menu Hari Ini
            </h2>
            <p className="mt-3 text-base leading-relaxed text-muted-foreground">
              Tiga keluarga adonan utama dan minuman pendamping, dibuat segar
              setiap pagi di dapur Cipete.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              size="sm"
              variant={onlyNutFree ? "soft" : "outline"}
              onClick={() => setOnlyNutFree((prev) => !prev)}
              aria-pressed={onlyNutFree}
            >
              Tanpa Kacang
            </Button>
            <Button
              type="button"
              size="sm"
              variant={onlyLowSugar ? "soft" : "outline"}
              onClick={() => setOnlyLowSugar((prev) => !prev)}
              aria-pressed={onlyLowSugar}
            >
              Rendah Manis
            </Button>

            <div className="relative w-full sm:w-52">
              <label htmlFor="menu-search" className="sr-only">
                Cari varian donat atau minuman
              </label>
              <MagnifyingGlass
                size={16}
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                id="menu-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari rasa..."
                className="h-9 rounded-full border-border bg-card pl-9 pr-8"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Hapus pencarian"
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:text-foreground"
                >
                  <X size={13} weight="bold" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </motion.div>

        {/* Underline editorial category navigation with layoutId spring indicator */}
        <div className="relative mt-8">
          <div className="overflow-x-auto pr-8 sm:pr-0">
            <div
              role="tablist"
              aria-label="Kategori menu"
              className="flex w-max min-w-full items-center gap-6 border-b border-border"
            >
              {MENU_CATEGORIES.map((cat) => {
                const isActive = category === cat.value;
                return (
                  <button
                    key={cat.value}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setCategory(cat.value)}
                    className={cn(
                      "relative cursor-pointer px-0.5 pt-1 pb-3 text-sm whitespace-nowrap transition-colors",
                      isActive
                        ? "font-semibold text-foreground"
                        : "font-medium text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {cat.label}
                    {isActive && (
                      <motion.span
                        layoutId="menu-active-tab"
                        transition={TAB_SPRING}
                        className="absolute inset-x-0 -bottom-[1px] h-[2.5px] rounded-full bg-primary dark:bg-gold"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-background to-transparent sm:hidden"
          />
        </div>

        {filteredItems.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={DOUGH_SPRING}
            className="mt-12 flex flex-col items-center justify-center border-y border-dashed border-border py-20 text-center"
          >
            <p className="font-display text-xl font-semibold text-foreground">
              Tidak ada varian yang cocok
            </p>
            <p className="mt-2 max-w-md text-sm text-muted-foreground">
              Coba hapus kata kunci pencarian atau tampilkan semua kategori
              menu harian kami.
            </p>
            <Button
              type="button"
              variant="outline"
              className="mt-6"
              onClick={resetFilters}
            >
              Reset Filter
            </Button>
          </motion.div>
        ) : (
          /* Frameless Editorial Lookbook Grid with smooth layout transitions */
          <motion.div
            layout
            className="mt-12 grid grid-cols-1 gap-x-8 gap-y-14 sm:grid-cols-2 lg:grid-cols-3"
          >
            <AnimatePresence mode="popLayout">
              {filteredItems.map((item, idx) => {
                const qtyInCart = getSingleQty(item.id);
                return (
                  <motion.article
                    key={item.id}
                    layout
                    initial={{ opacity: 0, y: 20, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.92 }}
                    transition={{
                      ...DOUGH_SPRING,
                      delay: Math.min(idx * 0.03, 0.18),
                    }}
                    className="group flex flex-col"
                  >
                    <motion.button
                      type="button"
                      onClick={() => setSelectedItem(item)}
                      whileHover={{ y: -4 }}
                      whileTap={{ scale: 0.98 }}
                      transition={POP_SPRING}
                      className="relative aspect-[4/3] w-full cursor-pointer overflow-hidden rounded-2xl bg-surface text-left focus-visible:outline-none"
                      aria-label={`Lihat detail ${item.name}`}
                    >
                      <Image
                        src={item.image}
                        alt={item.name}
                        fill
                        sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                        className="object-cover transition-transform duration-500 ease-out group-hover:scale-[1.06]"
                      />
                    </motion.button>

                    <div className="flex flex-1 flex-col pt-4">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-[11px] font-medium tracking-[0.12em] text-muted-foreground uppercase">
                          {item.categoryLabel}
                          {item.isFavorite ? " / Favorit" : ""}
                        </span>
                        <span className="font-mono text-sm font-semibold text-foreground tabular-nums">
                          {formatIDR(item.price)}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setSelectedItem(item)}
                        className="mt-1.5 cursor-pointer text-left"
                      >
                        <h3 className="font-display text-xl font-bold leading-snug text-foreground transition-colors group-hover:text-primary-text">
                          {item.name}
                        </h3>
                      </button>

                      <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-muted-foreground">
                        {item.shortDesc}
                      </p>

                      <div className="mt-auto flex items-center justify-between gap-3 border-t border-border/80 pt-4 mt-4">
                        <button
                          type="button"
                          onClick={() => setSelectedItem(item)}
                          className="cursor-pointer text-xs font-semibold text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground"
                        >
                          Lihat Detail
                        </button>

                        {qtyInCart === 0 ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="default"
                            onClick={() => {
                              addSingle(item.id, 1);
                              toast.success(`${item.name} masuk keranjang`);
                            }}
                          >
                            <Plus size={14} weight="bold" aria-hidden="true" />
                            <span>Tambah</span>
                          </Button>
                        ) : (
                          <motion.div
                            initial={{ scale: 0.85 }}
                            animate={{ scale: 1 }}
                            transition={POP_SPRING}
                            className="inline-flex h-8.5 items-center rounded-full border border-primary/35 bg-accent-soft px-1"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                updateSingleQty(item.id, qtyInCart - 1)
                              }
                              aria-label={`Kurangi ${item.name}`}
                              className="inline-flex size-6.5 cursor-pointer items-center justify-center rounded-full text-primary-text transition-colors hover:bg-primary/15"
                            >
                              <Minus size={13} weight="bold" aria-hidden="true" />
                            </button>
                            <motion.span
                              key={qtyInCart}
                              initial={{ scale: 1.35 }}
                              animate={{ scale: 1 }}
                              transition={POP_SPRING}
                              className="w-6 text-center font-mono text-xs font-semibold text-primary-text tabular-nums"
                            >
                              {qtyInCart}
                            </motion.span>
                            <button
                              type="button"
                              onClick={() =>
                                updateSingleQty(item.id, qtyInCart + 1)
                              }
                              aria-label={`Tambah ${item.name}`}
                              className="inline-flex size-6.5 cursor-pointer items-center justify-center rounded-full text-primary-text transition-colors hover:bg-primary/15"
                            >
                              <Plus size={13} weight="bold" aria-hidden="true" />
                            </button>
                          </motion.div>
                        )}
                      </div>
                    </div>
                  </motion.article>
                );
              })}
            </AnimatePresence>
          </motion.div>
        )}
      </div>

      <ProductDetailDialog
        item={selectedItem}
        open={selectedItem !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedItem(null);
        }}
      />
    </section>
  );
}
