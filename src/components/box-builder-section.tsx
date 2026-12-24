"use client";

import React, { useMemo, useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion } from "motion/react";
import {
  CheckCircle,
  Minus,
  Package,
  Plus,
  Sparkle,
  Trash,
  X,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import {
  DOUGH_SPRING,
  POP_SPRING,
  TAB_SPRING,
} from "@/components/motion-primitives";
import { Button } from "@/components/ui/button";
import { useCart } from "@/context/cart-context";
import {
  BESTSELLER_PRESETS,
  BOX_CONFIGS,
  DONUT_ITEMS,
  formatIDR,
} from "@/data/menu";
import { cn } from "cn";

export function BoxBuilderSection() {
  const { addCustomBox, setCartOpen } = useCart();

  const [boxId, setBoxId] = useState<"box-6" | "box-12">("box-6");
  const [slots, setSlots] = useState<string[]>([]);

  const config = BOX_CONFIGS[boxId];
  const filledCount = slots.length;
  const remainingCount = config.size - filledCount;
  const isComplete = filledCount === config.size;
  const fillRatio = filledCount / config.size;

  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const id of slots) {
      map[id] = (map[id] ?? 0) + 1;
    }
    return map;
  }, [slots]);

  const itemMap = useMemo(
    () => new Map(DONUT_ITEMS.map((item) => [item.id, item])),
    []
  );

  const estimatedSavings = useMemo(() => {
    if (filledCount === 0) {
      return config.regularEstimate - config.price;
    }
    const singleTotal = slots.reduce((sum, id) => {
      const found = itemMap.get(id);
      return sum + (found ? found.price : 0);
    }, 0);
    return Math.max(0, singleTotal - config.price);
  }, [filledCount, slots, itemMap, config]);

  const handleBoxSizeChange = (nextId: "box-6" | "box-12") => {
    setBoxId(nextId);
    const nextSize = BOX_CONFIGS[nextId].size;
    setSlots((prev) => prev.slice(0, nextSize));
  };

  const handleAddDonut = (donutId: string) => {
    if (slots.length >= config.size) return;
    setSlots((prev) => [...prev, donutId]);
  };

  const handleRemoveOneDonut = (donutId: string) => {
    setSlots((prev) => {
      const idx = prev.lastIndexOf(donutId);
      if (idx === -1) return prev;
      return [...prev.slice(0, idx), ...prev.slice(idx + 1)];
    });
  };

  const handleRemoveSlotIndex = (index: number) => {
    setSlots((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleFillBestseller = () => {
    setSlots([...BESTSELLER_PRESETS[boxId]]);
  };

  const handleClear = () => {
    setSlots([]);
  };

  const handleSubmitBox = () => {
    if (!isComplete) return;
    addCustomBox(boxId, counts);
    toast.success(`${config.label} masuk ke keranjang`);
    setSlots([]);
    setCartOpen(true);
  };

  return (
    <section id="box-builder" className="scroll-mt-20 py-20 md:py-28">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={DOUGH_SPRING}
          className="max-w-xl"
        >
          <h2 className="font-display text-3xl font-bold tracking-tight text-foreground sm:text-5xl">
            Susun Kotak Pilihanmu
          </h2>
          <p className="mt-3 text-base leading-relaxed text-muted-foreground">
            Campur bebas 9 varian donat dalam satu kotak kemasan rapi. Lebih
            hemat hingga Rp35.000 dibanding beli satuan.
          </p>
        </motion.div>

        <div className="mt-10 grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          {/* Left Sticky Box Tray */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={DOUGH_SPRING}
            className="rounded-2xl border border-border bg-card p-6 lg:sticky lg:top-24 lg:col-span-5"
          >
            <div
              role="group"
              aria-label="Pilih ukuran kotak"
              className="grid grid-cols-2 gap-2 rounded-2xl bg-surface p-1.5"
            >
              {(["box-6", "box-12"] as const).map((id) => {
                const option = BOX_CONFIGS[id];
                const active = boxId === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleBoxSizeChange(id)}
                    aria-pressed={active}
                    className={cn(
                      "relative flex cursor-pointer flex-col items-start rounded-xl px-3.5 py-2.5 text-left transition-colors",
                      active
                        ? "text-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId="box-size-pill"
                        transition={TAB_SPRING}
                        className="absolute inset-0 rounded-xl bg-card shadow-xs ring-1 ring-border"
                      />
                    )}
                    <span className="relative z-10 font-display text-sm font-semibold">
                      {option.label}
                    </span>
                    <span className="relative z-10 mt-0.5 font-mono text-xs font-medium text-primary-text tabular-nums">
                      {formatIDR(option.price)}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Package
                  size={18}
                  weight="regular"
                  aria-hidden="true"
                  className="text-primary-text"
                />
                <motion.span
                  key={`${boxId}-${filledCount}`}
                  initial={{ scale: 1.18 }}
                  animate={{ scale: 1 }}
                  transition={POP_SPRING}
                  className="font-mono text-sm font-semibold text-foreground tabular-nums"
                >
                  {filledCount} dari {config.size} terisi
                </motion.span>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="soft"
                  size="xs"
                  onClick={handleFillBestseller}
                >
                  <Sparkle size={13} weight="fill" aria-hidden="true" />
                  <span>Isi Paket Terlaris</span>
                </Button>
                {filledCount > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={handleClear}
                    aria-label="Kosongkan isi kotak"
                  >
                    <Trash size={13} weight="regular" aria-hidden="true" />
                    <span>Kosongkan</span>
                  </Button>
                )}
              </div>
            </div>

            {/* Smooth doughy fill bar */}
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-surface">
              <motion.div
                initial={false}
                animate={{ scaleX: fillRatio }}
                transition={DOUGH_SPRING}
                className={cn(
                  "h-full w-full origin-left rounded-full transition-colors",
                  isComplete ? "bg-gold" : "bg-primary"
                )}
              />
            </div>

            <div
              className={cn(
                "mt-4 grid gap-2.5",
                boxId === "box-6" ? "grid-cols-3" : "grid-cols-4"
              )}
            >
              {Array.from({ length: config.size }).map((_, idx) => {
                const donutId = slots[idx];
                const donut = donutId ? itemMap.get(donutId) : undefined;

                return (
                  <div
                    key={`${boxId}-slot-${idx}`}
                    className={cn(
                      "relative aspect-square overflow-hidden rounded-xl border transition-colors",
                      donut
                        ? "border-border bg-surface"
                        : "border-dashed border-border bg-surface/40"
                    )}
                  >
                    <AnimatePresence mode="popLayout">
                      {donut ? (
                        <motion.button
                          key={`${donut.id}-${idx}`}
                          type="button"
                          onClick={() => handleRemoveSlotIndex(idx)}
                          initial={{ scale: 0.45, rotate: -10, opacity: 0 }}
                          animate={{ scale: 1, rotate: 0, opacity: 1 }}
                          exit={{ scale: 0.55, opacity: 0 }}
                          whileHover={{ scale: 1.04 }}
                          whileTap={{ scale: 0.92 }}
                          transition={POP_SPRING}
                          aria-label={`Hapus ${donut.name} dari slot ${idx + 1}`}
                          className="group relative h-full w-full cursor-pointer"
                        >
                          <Image
                            src={donut.image}
                            alt={donut.name}
                            fill
                            sizes="120px"
                            className="object-cover"
                          />
                          <span className="absolute top-1.5 right-1.5 inline-flex size-5 items-center justify-center rounded-full bg-card/90 text-foreground opacity-90 shadow-xs transition-opacity group-hover:opacity-100">
                            <X size={11} weight="bold" aria-hidden="true" />
                          </span>
                        </motion.button>
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          <span className="font-mono text-xs text-muted-foreground/60 tabular-nums">
                            {idx + 1}
                          </span>
                        </div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>

            <div className="mt-5 space-y-3 border-t border-border pt-4">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Harga paket</span>
                <span className="font-mono text-base font-bold text-foreground tabular-nums">
                  {formatIDR(config.price)}
                </span>
              </div>

              {estimatedSavings > 0 && (
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">
                    Perkiraan hemat
                  </span>
                  <span className="font-mono font-semibold text-primary-text tabular-nums">
                    Hemat {formatIDR(estimatedSavings)}
                  </span>
                </div>
              )}

              <motion.div
                key={isComplete ? "ready" : "pending"}
                initial={isComplete ? { scale: 0.94 } : false}
                animate={isComplete ? { scale: [1, 1.03, 1] } : { scale: 1 }}
                transition={POP_SPRING}
              >
                <Button
                  type="button"
                  size="lg"
                  disabled={!isComplete}
                  onClick={handleSubmitBox}
                  className="mt-2 w-full"
                >
                  {isComplete ? (
                    <>
                      <CheckCircle size={18} weight="fill" aria-hidden="true" />
                      <span>Masukkan Kotak ke Keranjang</span>
                    </>
                  ) : (
                    <span>Pilih {remainingCount} Donat Lagi</span>
                  )}
                </Button>
              </motion.div>
            </div>
          </motion.div>

          {/* Right Flavor Picker Grid */}
          <div className="lg:col-span-7">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {DONUT_ITEMS.map((donut, idx) => {
                const qty = counts[donut.id] ?? 0;
                const boxFull = filledCount >= config.size;

                return (
                  <motion.div
                    key={donut.id}
                    initial={{ opacity: 0, y: 14 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.15 }}
                    transition={{
                      ...DOUGH_SPRING,
                      delay: Math.min(idx * 0.03, 0.18),
                    }}
                    whileHover={{ y: -2 }}
                    className={cn(
                      "flex items-center gap-3.5 rounded-2xl border bg-card p-3 transition-colors",
                      qty > 0 ? "border-primary/45" : "border-border"
                    )}
                  >
                    <div className="relative size-20 shrink-0 overflow-hidden rounded-xl bg-surface">
                      <Image
                        src={donut.image}
                        alt={donut.name}
                        fill
                        sizes="80px"
                        className="object-cover"
                      />
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-medium text-muted-foreground">
                        {donut.categoryLabel}
                      </p>
                      <h3 className="truncate font-display text-sm font-semibold text-foreground">
                        {donut.name}
                      </h3>
                      <p className="mt-0.5 font-mono text-xs text-muted-foreground tabular-nums">
                        Satuan {formatIDR(donut.price)}
                      </p>

                      <div className="mt-2.5 flex items-center gap-2">
                        {qty === 0 ? (
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            disabled={boxFull}
                            onClick={() => handleAddDonut(donut.id)}
                          >
                            <Plus size={12} weight="bold" aria-hidden="true" />
                            <span>Pilih</span>
                          </Button>
                        ) : (
                          <div className="inline-flex h-7 items-center rounded-full border border-primary/30 bg-accent-soft px-1">
                            <button
                              type="button"
                              onClick={() => handleRemoveOneDonut(donut.id)}
                              aria-label={`Kurangi ${donut.name}`}
                              className="inline-flex size-5.5 cursor-pointer items-center justify-center rounded-full text-primary-text hover:bg-primary/15"
                            >
                              <Minus size={12} weight="bold" aria-hidden="true" />
                            </button>
                            <motion.span
                              key={qty}
                              initial={{ scale: 1.35 }}
                              animate={{ scale: 1 }}
                              transition={POP_SPRING}
                              className="w-6 text-center font-mono text-xs font-semibold text-primary-text tabular-nums"
                            >
                              {qty}
                            </motion.span>
                            <button
                              type="button"
                              disabled={boxFull}
                              onClick={() => handleAddDonut(donut.id)}
                              aria-label={`Tambah ${donut.name}`}
                              className="inline-flex size-5.5 cursor-pointer items-center justify-center rounded-full text-primary-text hover:bg-primary/15 disabled:opacity-40"
                            >
                              <Plus size={12} weight="bold" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
