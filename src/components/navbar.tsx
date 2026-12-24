"use client";

import React, { useEffect, useState } from "react";
import { motion, useScroll, useSpring, useTransform } from "motion/react";
import { useTheme } from "next-themes";
import { List, Moon, ShoppingBag, Sun } from "@phosphor-icons/react";
import { BrandMedallion } from "@/components/brand-logo";
import {
  POP_SPRING,
  ScrollProgressBar,
} from "@/components/motion-primitives";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useCart } from "@/context/cart-context";

const NAV_LINKS = [
  { href: "#menu", label: "Menu" },
  { href: "#box-builder", label: "Susun Box" },
  { href: "#batch", label: "Jadwal Batch" },
  { href: "#outlet", label: "Outlet" },
];

export function Navbar() {
  const { totalItems, setCartOpen } = useCart();
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const { scrollY } = useScroll();
  const rawRotate = useTransform(scrollY, [0, 3200], [0, 360]);
  const smoothRotate = useSpring(rawRotate, {
    stiffness: 120,
    damping: 24,
    restDelta: 0.2,
  });

  useEffect(() => {
    setMounted(true);
  }, []);

  const isDark = mounted && resolvedTheme === "dark";

  return (
    <header className="sticky top-0 z-40 h-[72px] w-full border-b border-border/80 bg-background/92 backdrop-blur-md">
      <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <a
          href="#"
          className="group inline-flex items-center gap-3 py-1 pr-2 text-foreground transition-opacity hover:opacity-90"
        >
          <motion.div
            style={{ rotate: smoothRotate }}
            whileHover={{ scale: 1.08 }}
            transition={POP_SPRING}
            className="shrink-0"
          >
            <BrandMedallion size={40} />
          </motion.div>
          <div className="flex flex-col leading-none">
            <span className="text-[10px] font-medium tracking-[0.22em] text-muted-foreground lowercase">
              donat
            </span>
            <span className="font-display text-lg font-bold tracking-tight text-foreground lowercase">
              tempo
            </span>
          </div>
        </a>

        <nav
          aria-label="Navigasi utama"
          className="hidden items-center gap-8 lg:flex"
        >
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="relative py-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground whitespace-nowrap after:absolute after:inset-x-0 after:bottom-0 after:h-[1.5px] after:origin-left after:scale-x-0 after:bg-gold after:transition-transform after:duration-200 hover:after:scale-x-100"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={
              isDark ? "Ganti ke mode terang" : "Ganti ke mode gelap"
            }
            onClick={() => setTheme(isDark ? "light" : "dark")}
          >
            <motion.span
              key={isDark ? "sun" : "moon"}
              initial={{ rotate: -45, scale: 0.75, opacity: 0 }}
              animate={{ rotate: 0, scale: 1, opacity: 1 }}
              transition={POP_SPRING}
              className="inline-flex"
            >
              {isDark ? (
                <Sun size={18} weight="regular" aria-hidden="true" />
              ) : (
                <Moon size={18} weight="regular" aria-hidden="true" />
              )}
            </motion.span>
          </Button>

          <Button
            type="button"
            variant="outline"
            onClick={() => setCartOpen(true)}
            className="relative gap-2 border-border bg-card/80 px-4"
            aria-label={`Buka keranjang belanja, ${totalItems} item`}
          >
            <ShoppingBag size={18} weight="regular" aria-hidden="true" />
            <span className="hidden sm:inline">Keranjang</span>
            <motion.span
              key={totalItems}
              initial={totalItems > 0 ? { scale: 0.6 } : false}
              animate={{ scale: [1, 1.32, 0.94, 1] }}
              transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
              aria-live="polite"
              className="inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 py-0.5 font-mono text-[11px] font-semibold leading-none text-primary-foreground tabular-nums"
            >
              {totalItems}
            </motion.span>
          </Button>

          <div className="lg:hidden">
            <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
              <SheetTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Buka menu navigasi"
                  />
                }
              >
                <List size={20} weight="bold" aria-hidden="true" />
              </SheetTrigger>
              <SheetContent side="right" className="max-w-xs">
                <SheetHeader>
                  <SheetTitle className="flex items-center gap-2.5">
                    <BrandMedallion size={30} />
                    <span className="lowercase">donat tempo</span>
                  </SheetTitle>
                </SheetHeader>
                <nav
                  aria-label="Navigasi seluler"
                  className="flex flex-col gap-1 p-5"
                >
                  {NAV_LINKS.map((link) => (
                    <a
                      key={link.href}
                      href={link.href}
                      onClick={() => setMobileNavOpen(false)}
                      className="rounded-xl px-3.5 py-3 text-base font-medium text-foreground transition-colors hover:bg-surface"
                    >
                      {link.label}
                    </a>
                  ))}
                  <div className="pt-4">
                    <Button
                      type="button"
                      className="w-full"
                      onClick={() => {
                        setMobileNavOpen(false);
                        setCartOpen(true);
                      }}
                    >
                      Buka Keranjang ({totalItems})
                    </Button>
                  </div>
                </nav>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </div>

      {/* Gold scroll progress indicator pinned to navbar bottom edge */}
      <ScrollProgressBar />
    </header>
  );
}
