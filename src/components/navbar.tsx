"use client";

import { useState } from "react";
import Link from "next/link";
import { Menu, X, Gauge } from "lucide-react";
import { Button } from "@/components/ui/primitives";

export function Navbar({ onJumpToCalculator }: { onJumpToCalculator?: () => void }) {
  const [open, setOpen] = useState(false);

  const navItems = [
    { label: "Optimizer", href: "/#optimizer" },
    { label: "How it works", href: "/#how-it-works" },
    { label: "Pricing catalog", href: "/#providers" },
    { label: "FAQ", href: "/#faq" },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-200/80 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-950 text-emerald-400 shadow-xs">
            <Gauge className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="flex items-baseline gap-2">
            <span className="text-base font-semibold tracking-tight text-zinc-950">
              TokenPilot
            </span>
            <span className="hidden text-xs font-medium text-zinc-500 sm:inline">
              by Meterline
            </span>
          </div>
        </Link>

        <nav className="hidden items-center gap-7 md:flex" aria-label="Primary">
          {navItems.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="text-sm font-medium text-zinc-600 transition-colors hover:text-zinc-950"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          <Button
            variant="emerald"
            size="sm"
            onClick={() => {
              if (onJumpToCalculator) {
                onJumpToCalculator();
              } else {
                window.location.href = "/#optimizer";
              }
            }}
          >
            Calculate Savings
          </Button>
        </div>

        <button
          type="button"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-zinc-700 hover:bg-zinc-100 md:hidden"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={open ? "Close navigation menu" : "Open navigation menu"}
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {open && (
        <div className="border-t border-zinc-200 bg-white px-4 py-4 md:hidden">
          <nav className="flex flex-col gap-3" aria-label="Mobile navigation">
            {navItems.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className="rounded-lg px-2 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
              >
                {item.label}
              </a>
            ))}
            <Button
              variant="emerald"
              className="mt-1 w-full"
              onClick={() => {
                setOpen(false);
                if (onJumpToCalculator) {
                  onJumpToCalculator();
                } else {
                  window.location.href = "/#optimizer";
                }
              }}
            >
              Calculate Savings
            </Button>
          </nav>
        </div>
      )}
    </header>
  );
}

